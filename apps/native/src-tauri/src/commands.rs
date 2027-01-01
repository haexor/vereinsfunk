//! Die einzigen Befehle der Oberflaeche (specs/011, contracts/native.md). Fehler sind feste Woerter ohne Werte.

use crate::{
    session_token::{Entry, SystemEntry, Unavailable},
    store::Store,
};
use std::{collections::HashMap, sync::Mutex};
use tauri::State;

/// `None`, wenn sich die Datei nicht oeffnen liess: Die App laeuft dann ohne Gedaechtnis.
pub struct DeviceStore(pub Mutex<Option<Store>>);

impl DeviceStore {
    fn with<T>(
        &self,
        action: impl FnOnce(&mut Store) -> rusqlite::Result<T>,
    ) -> Result<T, &'static str> {
        let mut store = self.0.lock().map_err(|_| "storage_failed")?;
        store
            .as_mut()
            .and_then(|store| action(store).ok())
            .ok_or("storage_failed")
    }
}

fn unavailable(_: Unavailable) -> &'static str {
    "unavailable"
}

#[tauri::command(async)]
pub fn device_values_load(
    store: State<DeviceStore>,
) -> Result<HashMap<String, String>, &'static str> {
    store.with(|store| store.values())
}

#[tauri::command(async)]
pub fn device_value_set(
    store: State<DeviceStore>,
    key: String,
    value: String,
) -> Result<(), &'static str> {
    store.with(|store| store.set(&key, &value))
}

#[tauri::command(async)]
pub fn device_value_remove(store: State<DeviceStore>, key: String) -> Result<(), &'static str> {
    store.with(|store| store.remove(&key))
}

#[tauri::command(async)]
pub fn device_values_clear(store: State<DeviceStore>) -> Result<(), &'static str> {
    store.with(Store::clear)
}

#[tauri::command(async)]
pub fn session_token_read() -> Result<Option<String>, &'static str> {
    SystemEntry.read().map_err(unavailable)
}

#[tauri::command(async)]
pub fn session_token_write(token: String) -> Result<(), &'static str> {
    SystemEntry.write(&token).map_err(unavailable)
}

#[tauri::command(async)]
pub fn session_token_clear() -> Result<(), &'static str> {
    SystemEntry.clear().map_err(unavailable)
}
