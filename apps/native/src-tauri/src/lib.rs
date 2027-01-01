mod commands;
mod session_token;
mod store;
mod store_migrations;

use commands::DeviceStore;
use std::{fs, sync::Mutex};
use store::Store;
use tauri::{App, Manager};

fn open_store(app: &App) -> Option<Store> {
    let directory = app.path().app_local_data_dir().ok()?;
    fs::create_dir_all(&directory).ok()?;
    Store::open(&directory.join("device.db")).ok()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Muss das erste Plugin sein. Zwei Prozesse meldeten sich beim Erneuern der Sitzung gegenseitig ab.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(
        |app, _arguments, _directory| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        },
    ));
    builder
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(DeviceStore(Mutex::new(open_store(app))));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::device_values_load,
            commands::device_value_set,
            commands::device_value_remove,
            commands::device_values_clear,
            commands::session_token_read,
            commands::session_token_write,
            commands::session_token_clear,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
