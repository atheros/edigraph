use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::{ipc::InvokeBody, ipc::Request, AppHandle, Manager};
use tauri_plugin_fs::FsExt;
use tempfile::NamedTempFile;

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn error(e: impl ToString) -> String {
    e.to_string()
}

// Dialog grants last one session. Persist only the exact project files selected
// by the user, independently of the webview's untrusted Recent metadata.
struct Access {
    list: PathBuf,
    recent: Vec<PathBuf>,
    target: PathBuf,
}

impl Access {
    fn check(app: &AppHandle, path: &Path, require_dialog: bool) -> Result<Self, String> {
        let extension = path
            .extension()
            .and_then(|v| v.to_str())
            .unwrap_or_default();
        if !path.is_absolute()
            || !["edigraph", "json"]
                .iter()
                .any(|e| extension.eq_ignore_ascii_case(e))
        {
            return Err("Invalid project path".into());
        }
        let list = app
            .path()
            .app_local_data_dir()
            .map_err(error)?
            .join("recent-files.json");
        let recent: Vec<PathBuf> = fs::read(&list)
            .ok()
            .and_then(|data| serde_json::from_slice(&data).ok())
            .unwrap_or_default();
        let target = match fs::canonicalize(path) {
            Ok(existing) => existing,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let parent = path.parent().ok_or("Missing directory")?;
                fs::canonicalize(parent)
                    .map_err(error)?
                    .join(path.file_name().ok_or("Missing name")?)
            }
            Err(e) => return Err(error(e)),
        };
        if !app.fs_scope().is_allowed(path) && (require_dialog || !recent.contains(&target)) {
            return Err("choose-project".into());
        }
        Ok(Self {
            list,
            recent,
            target,
        })
    }

    fn remember(mut self) -> Result<(), String> {
        self.recent.retain(|p| p != &self.target);
        self.recent.insert(0, self.target);
        self.recent.truncate(20);
        fs::create_dir_all(self.list.parent().unwrap()).map_err(error)?;
        replace(
            &self.list,
            &serde_json::to_vec(&self.recent).map_err(error)?,
            None,
        )
    }
}

fn replace(path: &Path, bytes: &[u8], expected: Option<&str>) -> Result<(), String> {
    let mut temp =
        NamedTempFile::new_in(path.parent().ok_or("Missing directory")?).map_err(error)?;
    if let Ok(metadata) = path.metadata() {
        if metadata.permissions().readonly() {
            return Err("File is read-only".into());
        }
        temp.as_file()
            .set_permissions(metadata.permissions())
            .map_err(error)?;
    }
    temp.write_all(bytes).map_err(error)?;
    temp.as_file().sync_all().map_err(error)?;
    if let Some(expected) = expected {
        let current = fs::read(path).map_err(|_| "project-changed")?;
        if digest(&current) != expected {
            return Err("project-changed".into());
        }
    }
    temp.persist(path).map_err(error)?;
    Ok(())
}

#[tauri::command]
pub async fn read_project_file(app: AppHandle, path: PathBuf) -> Result<(String, String), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let access = Access::check(&app, &path, false)?;
        let text = fs::read_to_string(&access.target).map_err(error)?;
        let hash = digest(text.as_bytes());
        let _ = access.remember();
        Ok((text, hash))
    })
    .await
    .map_err(error)?
}

#[tauri::command]
pub async fn write_project_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let header = |key| {
        request
            .headers()
            .get(key)
            .and_then(|value| value.to_str().ok())
    };
    let path = percent_encoding::percent_decode_str(
        header("x-edigraph-path").ok_or("Missing project path")?,
    )
    .decode_utf8()
    .map_err(error)?
    .into_owned();
    let expected = header("x-edigraph-hash").map(str::to_owned);
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Missing project data".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let access = Access::check(&app, Path::new(&path), expected.is_none())?;
        replace(&access.target, &bytes, expected.as_deref())?;
        let _ = access.remember();
        Ok(digest(&bytes))
    })
    .await
    .map_err(error)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guarded_save_checks_contents_and_preserves_external_changes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("model.edigraph");
        replace(&path, b"one", None).unwrap();
        replace(&path, b"two", Some(&digest(b"one"))).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        fs::write(&path, b"external").unwrap();
        assert_eq!(
            replace(&path, b"three", Some(&digest(b"two"))).unwrap_err(),
            "project-changed"
        );
        assert_eq!(fs::read(&path).unwrap(), b"external");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
        fs::remove_file(&path).unwrap();
        assert!(replace(&path, b"three", Some(&digest(b"two"))).is_err());
        assert!(!path.exists());
    }
}
