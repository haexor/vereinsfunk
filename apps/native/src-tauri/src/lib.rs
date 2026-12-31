/// Schreibt, liest und loescht einen Testeintrag im Schluesselspeicher des Betriebssystems.
#[tauri::command]
fn keystore_check() -> String {
    #[cfg(target_os = "android")]
    {
        "auf Android noch nicht eingebaut".into()
    }
    #[cfg(not(target_os = "android"))]
    {
        let run = || -> keyring::Result<bool> {
            let entry = keyring::Entry::new("de.playerboard.vereinsfunk", "keystore-check")?;
            entry.set_password("test")?;
            let matches = entry.get_password()? == "test";
            entry.delete_credential()?;
            Ok(matches)
        };
        match run() {
            Ok(true) => "in Ordnung".into(),
            Ok(false) => "liest etwas anderes, als geschrieben wurde".into(),
            Err(error) => format!("Fehler: {error}"),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![keystore_check])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
