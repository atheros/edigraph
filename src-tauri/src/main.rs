#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod mcp;
mod project_file;
mod recovery;

fn main() {
    let builder = tauri::Builder::default()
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
            project_file::read_project_file,
            project_file::write_project_file,
            recovery::read_project_recovery,
            recovery::write_project_recovery,
            recovery::clear_project_recovery,
        ]);

    // Send Cmd+Q through the same close request as the window button.
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| {
            use tauri::menu::{Menu, MenuItem};

            let menu = Menu::default(app)?;
            let items = menu.items()?;
            let app_menu = items[0].as_submenu().expect("the macOS app menu");
            let quit =
                MenuItem::with_id(app, "quit-edigraph", "Quit Edigraph", true, Some("Cmd+Q"))?;
            app_menu.remove_at(app_menu.items()?.len() - 1)?;
            app_menu.append(&quit)?;
            Ok(menu)
        })
        .on_menu_event(|app, event| {
            use tauri::Manager;

            if event.id() == "quit-edigraph" {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.close();
                }
            }
        });

    builder
        .run(tauri::generate_context!())
        .expect("Edigraph could not start");
}
