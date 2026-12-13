use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    body::{Bytes, Incoming},
    header,
    server::conn::http1,
    service::service_fn,
    Method, Request, Response, StatusCode,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    convert::Infallible,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tauri::{
    ipc::{Channel, InvokeBody},
    AppHandle, Manager, State,
};
use tokio::{
    net::TcpListener,
    sync::{oneshot, Mutex as AsyncMutex, Semaphore},
    task::JoinSet,
    time::timeout,
};

const ADDRESS: SocketAddr =
    SocketAddr::new(std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST), 31358);
const ENDPOINT: &str = "http://127.0.0.1:31358/mcp";
const MAX_REQUEST: usize = 1024 * 1024;
const MAX_PROJECT: u64 = 64 * 1024 * 1024;
static NEXT_REQUEST: AtomicU64 = AtomicU64::new(1);

#[derive(Deserialize, Serialize)]
#[serde(default)]
struct Config {
    enabled: bool,
    authorization_required: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    token: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            enabled: false,
            authorization_required: true,
            token: None,
        }
    }
}

impl Config {
    fn status(&self, listener: Option<&Listener>, error: Option<String>) -> McpStatus {
        McpStatus {
            enabled: self.enabled,
            authorization_required: self.authorization_required,
            running: listener.is_some(),
            endpoint: ENDPOINT,
            token: listener
                .filter(|_| self.authorization_required)
                .map(|listener| listener.authorization.token.clone()),
            error,
        }
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(message)?
        .join("mcp.json"))
}

fn read_config(path: &Path) -> Result<Config, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("Could not read {}. {error}", path.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(error) => Err(message(error)),
    }
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(message)?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn write_config(path: &Path, config: &Config) -> Result<(), String> {
    fs::create_dir_all(path.parent().expect("MCP config directory")).map_err(message)?;
    let temp = path.with_extension(format!("{}.tmp", random_token()?));
    let bytes = serde_json::to_vec_pretty(config).map_err(message)?;
    write_new_file(&temp, &bytes)?;
    if let Err(error) = fs::rename(&temp, path) {
        let _ = fs::remove_file(temp);
        return Err(message(error));
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct McpStatus {
    enabled: bool,
    authorization_required: bool,
    running: bool,
    endpoint: &'static str,
    token: Option<String>,
    error: Option<String>,
}

#[derive(Clone, Serialize)]
pub(crate) struct HttpRequest {
    id: String,
    headers: Vec<(String, String)>,
    body: String,
}

#[derive(Deserialize)]
pub struct HttpReply {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
}

type Pending = Mutex<HashMap<String, oneshot::Sender<HttpReply>>>;

struct PendingRequest {
    id: String,
    requests: Arc<Pending>,
}

impl Drop for PendingRequest {
    fn drop(&mut self) {
        self.requests.lock().unwrap().remove(&self.id);
    }
}

struct Authorization {
    required: AtomicBool,
    token: String,
}

struct Listener {
    authorization: Arc<Authorization>,
    pending: Arc<Pending>,
    task: tauri::async_runtime::JoinHandle<()>,
}

impl Listener {
    async fn stop(self) {
        self.task.abort();
        let _ = self.task.await;
    }
}

#[derive(Default)]
struct Connection {
    channel: Option<Channel<HttpRequest>>,
    listener: Option<Listener>,
}

#[derive(Default)]
pub struct McpState(AsyncMutex<Connection>);

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn auth_matches(supplied: &[u8], expected: &[u8]) -> bool {
    supplied.len() == expected.len()
        && supplied
            .iter()
            .zip(expected)
            .fold(0, |diff, (a, b)| diff | (a ^ b))
            == 0
}

type HttpResponse = Response<Full<Bytes>>;

fn http_error(status: StatusCode, error: &str) -> HttpResponse {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(Full::new(Bytes::copy_from_slice(error.as_bytes())))
        .unwrap()
}

async fn forward_request(
    request: Request<Incoming>,
    authorization: Arc<Authorization>,
    channel: Channel<HttpRequest>,
    pending: Arc<Pending>,
    limit: Arc<Semaphore>,
) -> HttpResponse {
    let headers = request.headers();
    let valid_host = headers
        .get(header::HOST)
        .and_then(|host| host.to_str().ok())
        .is_some_and(|host| {
            host == "127.0.0.1:31358" || host.eq_ignore_ascii_case("localhost:31358")
        });
    if !valid_host || headers.contains_key(header::ORIGIN) {
        return http_error(
            StatusCode::FORBIDDEN,
            "This endpoint accepts local MCP clients.",
        );
    }
    if request.uri().path() != "/mcp" {
        return http_error(StatusCode::NOT_FOUND, "MCP endpoint is /mcp.");
    }
    if authorization.required.load(Ordering::Acquire)
        && !headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok()?.split_once(' '))
            .is_some_and(|(scheme, token)| {
                scheme.eq_ignore_ascii_case("Bearer")
                    && auth_matches(token.as_bytes(), authorization.token.as_bytes())
            })
    {
        let mut reply = http_error(
            StatusCode::UNAUTHORIZED,
            "A valid Edigraph access token is required.",
        );
        reply.headers_mut().insert(
            header::WWW_AUTHENTICATE,
            header::HeaderValue::from_static("Bearer"),
        );
        return reply;
    }
    if request.method() != Method::POST {
        let mut reply = http_error(
            StatusCode::METHOD_NOT_ALLOWED,
            "Send MCP requests using POST.",
        );
        reply
            .headers_mut()
            .insert(header::ALLOW, header::HeaderValue::from_static("POST"));
        return reply;
    }
    let Ok(_permit) = limit.try_acquire() else {
        return http_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Edigraph is handling too many requests.",
        );
    };
    let headers = headers
        .iter()
        .filter(|(name, _)| *name != header::AUTHORIZATION)
        .filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_owned())))
        .collect();
    let body = match timeout(
        Duration::from_secs(10),
        Limited::new(request.into_body(), MAX_REQUEST).collect(),
    )
    .await
    {
        Ok(Ok(body)) => body.to_bytes(),
        Ok(Err(error)) if error.is::<http_body_util::LengthLimitError>() => {
            return http_error(StatusCode::PAYLOAD_TOO_LARGE, "MCP request exceeds 1 MiB.");
        }
        Ok(Err(_)) => {
            return http_error(StatusCode::BAD_REQUEST, "Could not read the MCP request.")
        }
        Err(_) => {
            return http_error(
                StatusCode::REQUEST_TIMEOUT,
                "Timed out reading the MCP request.",
            )
        }
    };
    let Ok(body) = String::from_utf8(body.to_vec()) else {
        return http_error(StatusCode::BAD_REQUEST, "MCP requests must use UTF-8.");
    };

    let id = NEXT_REQUEST.fetch_add(1, Ordering::Relaxed).to_string();
    let (sender, receiver) = oneshot::channel();
    pending.lock().unwrap().insert(id.clone(), sender);
    let _request = PendingRequest {
        id: id.clone(),
        requests: pending,
    };
    if channel.send(HttpRequest { id, headers, body }).is_err() {
        return http_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "The Edigraph editor is unavailable.",
        );
    }

    match timeout(Duration::from_secs(120), receiver).await {
        Ok(Ok(reply)) => {
            let mut response = Response::builder().status(reply.status);
            for (name, value) in reply.headers {
                response = response.header(name, value);
            }
            response
                .body(Full::new(Bytes::from(reply.body)))
                .unwrap_or_else(|_| {
                    http_error(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "The editor returned an invalid response.",
                    )
                })
        }
        Ok(Err(_)) => http_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "The Edigraph editor is unavailable.",
        ),
        Err(_) => http_error(
            StatusCode::GATEWAY_TIMEOUT,
            "The Edigraph editor did not finish in time.",
        ),
    }
}

fn serve(
    socket: TcpListener,
    token: String,
    authorization_required: bool,
    channel: Channel<HttpRequest>,
) -> Listener {
    let authorization = Arc::new(Authorization {
        required: AtomicBool::new(authorization_required),
        token,
    });
    let pending = Arc::new(Pending::default());
    let policy = authorization.clone();
    let requests = pending.clone();
    let task = tauri::async_runtime::spawn(async move {
        let mut connections = JoinSet::new();
        let limit = Arc::new(Semaphore::new(8));
        loop {
            while connections.try_join_next().is_some() {}
            let Ok((stream, _)) = socket.accept().await else {
                break;
            };
            if connections.len() >= 32 {
                continue;
            }
            let (authorization, channel, requests, limit) = (
                policy.clone(),
                channel.clone(),
                requests.clone(),
                limit.clone(),
            );
            connections.spawn(async move {
                let handler = service_fn(move |request| {
                    let processing = forward_request(
                        request,
                        authorization.clone(),
                        channel.clone(),
                        requests.clone(),
                        limit.clone(),
                    );
                    async move { Ok::<_, Infallible>(processing.await) }
                });
                let _ = http1::Builder::new()
                    .timer(TokioTimer::new())
                    .header_read_timeout(Duration::from_secs(10))
                    .keep_alive(false)
                    .serve_connection(TokioIo::new(stream), handler)
                    .await;
            });
        }
    });
    Listener {
        authorization,
        pending,
        task,
    }
}

enum ConfigChange {
    Enabled(bool),
    AuthorizationRequired(bool),
}

async fn update_listener(
    connection: &mut Connection,
    path: &Path,
    requested: Option<ConfigChange>,
) -> Result<McpStatus, String> {
    let mut config = read_config(path)?;
    match requested {
        Some(ConfigChange::Enabled(enabled)) => config.enabled = enabled,
        Some(ConfigChange::AuthorizationRequired(required)) => {
            config.authorization_required = required;
        }
        None => {}
    }
    if !config.enabled {
        if requested.is_some() {
            write_config(path, &config)?;
        }
        if let Some(listener) = connection.listener.take() {
            listener.stop().await;
        }
    } else if let Some(listener) = &connection.listener {
        if requested.is_some() {
            write_config(path, &config)?;
            listener
                .authorization
                .required
                .store(config.authorization_required, Ordering::Release);
        }
    } else {
        let socket = match TcpListener::bind(ADDRESS).await {
            Ok(socket) => socket,
            Err(error) => {
                let error = format!("Could not listen at {ENDPOINT}. {error}");
                match requested {
                    Some(ConfigChange::Enabled(_)) => return Err(error),
                    Some(ConfigChange::AuthorizationRequired(_)) => write_config(path, &config)?,
                    None => {}
                }
                return Ok(config.status(None, Some(error)));
            }
        };
        let channel = connection
            .channel
            .clone()
            .ok_or("The Edigraph editor is unavailable.")?;
        let missing_token = !config.token.as_ref().is_some_and(|token| {
            token.len() == 64 && token.bytes().all(|byte| byte.is_ascii_hexdigit())
        });
        if missing_token {
            config.token = Some(random_token()?);
        }
        if missing_token || requested.is_some() {
            write_config(path, &config)?;
        }
        connection.listener = Some(serve(
            socket,
            config.token.clone().unwrap(),
            config.authorization_required,
            channel,
        ));
    }
    Ok(config.status(connection.listener.as_ref(), None))
}

#[tauri::command]
pub async fn mcp_connect(
    app: AppHandle,
    state: State<'_, McpState>,
    channel: Channel<HttpRequest>,
) -> Result<McpStatus, String> {
    let mut connection = state.0.lock().await;
    if let Some(listener) = connection.listener.take() {
        listener.stop().await;
    }
    connection.channel = Some(channel);
    update_listener(&mut connection, &config_path(&app)?, None).await
}

#[tauri::command]
pub async fn mcp_set_enabled(
    app: AppHandle,
    state: State<'_, McpState>,
    enabled: bool,
) -> Result<McpStatus, String> {
    update_listener(
        &mut *state.0.lock().await,
        &config_path(&app)?,
        Some(ConfigChange::Enabled(enabled)),
    )
    .await
}

#[tauri::command]
pub async fn mcp_set_authorization_required(
    app: AppHandle,
    state: State<'_, McpState>,
    required: bool,
) -> Result<McpStatus, String> {
    update_listener(
        &mut *state.0.lock().await,
        &config_path(&app)?,
        Some(ConfigChange::AuthorizationRequired(required)),
    )
    .await
}

#[tauri::command]
pub async fn mcp_respond(
    state: State<'_, McpState>,
    id: String,
    reply: HttpReply,
) -> Result<(), String> {
    if let Some(listener) = &state.0.lock().await.listener {
        if let Some(sender) = listener.pending.lock().unwrap().remove(&id) {
            let _ = sender.send(reply);
        }
    }
    Ok(())
}

async fn check_request(state: &McpState, id: &str) -> Result<(), String> {
    if state
        .0
        .lock()
        .await
        .listener
        .as_ref()
        .is_some_and(|listener| listener.pending.lock().unwrap().contains_key(id))
    {
        Ok(())
    } else {
        Err("The MCP request is no longer active.".into())
    }
}

fn local_path(value: &str, extensions: &[&str]) -> Result<PathBuf, String> {
    let path = PathBuf::from(value);
    if !path.is_absolute() {
        return Err("Supply an absolute local file path.".into());
    }
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        let disk = matches!(path.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_)));
        if !disk || value[2..].contains(':') {
            return Err("Supply an absolute path on a local drive.".into());
        }
    }
    if !path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extensions
                .iter()
                .any(|allowed| extension.eq_ignore_ascii_case(allowed))
        })
    {
        return Err(format!(
            "Use a path with one of these extensions: {}.",
            extensions.join(", ")
        ));
    }
    Ok(path)
}

#[tauri::command]
pub async fn mcp_read_project(
    state: State<'_, McpState>,
    id: String,
    path: String,
) -> Result<String, String> {
    check_request(&state, &id).await?;
    let path = local_path(&path, &["edigraph", "json"])?;
    tauri::async_runtime::spawn_blocking(move || {
        if !fs::metadata(&path).map_err(message)?.is_file() {
            return Err("The project path must refer to a file.".into());
        }
        let mut bytes = Vec::new();
        File::open(path)
            .map_err(message)?
            .take(MAX_PROJECT + 1)
            .read_to_end(&mut bytes)
            .map_err(message)?;
        if bytes.len() as u64 > MAX_PROJECT {
            return Err("MCP project files are limited to 64 MiB.".into());
        }
        String::from_utf8(bytes).map_err(message)
    })
    .await
    .map_err(message)?
}

fn write_new_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::AlreadyExists {
            "The output file already exists. Choose a new path.".into()
        } else {
            message(error)
        }
    })?;
    if let Err(error) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(message(error));
    }
    Ok(())
}

#[tauri::command]
pub async fn mcp_write_file(
    state: State<'_, McpState>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let header = |name| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
    };
    check_request(
        &state,
        header("x-edigraph-request").ok_or("Missing MCP request ID.")?,
    )
    .await?;
    let path = percent_encoding::percent_decode_str(
        header("x-edigraph-path").ok_or("Missing output path.")?,
    )
    .decode_utf8()
    .map_err(message)?;
    let path = local_path(&path, &["edigraph", "json", "3mf", "stl", "png", "pgm", "jpg"])?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected binary output.".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || write_new_file(&path, &bytes))
        .await
        .map_err(message)?
}
