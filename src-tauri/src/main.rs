#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod mcp;

fn main() {
    tauri::Builder::default()
        .manage(mcp::McpState::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            mcp::mcp_connect,
            mcp::mcp_set_enabled,
            mcp::mcp_set_authorization_required,
            mcp::mcp_respond,
            mcp::mcp_read_project,
            mcp::mcp_write_file,
        ])
        .run(tauri::generate_context!())
        .expect("Edigraph could not start");
}
