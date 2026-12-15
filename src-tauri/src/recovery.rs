use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};
use tauri::{
    ipc::{InvokeBody, Request},
    AppHandle, Manager,
};

fn recovery_path(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join("recovery.edigraph"))
}

fn remove_if_present(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

fn replace_recovery(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let staging = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::create_dir_all(path.parent().expect("recovery path has a parent"))?;
    let result = (|| {
        let mut file = File::create(&staging)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&staging, path)
    })();
    if result.is_err() {
        let _ = remove_if_present(&staging);
    }
    result
}

#[tauri::command]
pub async fn read_project_recovery(app: AppHandle) -> Result<Option<String>, String> {
    let path = recovery_path(&app).map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn write_project_recovery(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected binary project data.".into());
    };
    let path = recovery_path(&app).map_err(|error| error.to_string())?;
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        replace_recovery(&path, &bytes).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn clear_project_recovery(app: AppHandle) -> Result<(), String> {
    let path = recovery_path(&app).map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        remove_if_present(&path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
