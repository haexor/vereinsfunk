use super::{system::outcome, Entry as _, SystemEntry, Unavailable};
use keyring::{mock, Entry, Error};

#[test]
fn reads_what_was_written_and_forgets_it() {
    keyring::set_default_credential_builder(mock::default_credential_builder());
    let entry = Entry::new("test", "token").unwrap();
    assert_eq!(outcome(entry.get_password()), Ok(None));
    entry.set_password("geheim").unwrap();
    assert_eq!(outcome(entry.get_password()), Ok(Some("geheim".into())));
    assert_eq!(outcome(entry.delete_credential()), Ok(Some(())));
    assert_eq!(outcome(entry.delete_credential()), Ok(None));
}

#[test]
fn reports_a_missing_keystore_without_details() {
    let error = Error::BadEncoding(b"geheim".to_vec());
    assert_eq!(outcome::<String>(Err(error)), Err(Unavailable));
    assert_eq!(format!("{Unavailable:?}"), "Unavailable");
}

/// Benutzt den echten Schluesselspeicher, laeuft deshalb nur auf Zuruf (app-check.yml unter Windows):
/// cargo test real_keystore -- --ignored
#[test]
#[ignore]
fn real_keystore_keeps_one_token() {
    SystemEntry.write("erstes").unwrap();
    SystemEntry.write("zweites").unwrap();
    assert_eq!(SystemEntry.read(), Ok(Some("zweites".into())));
    SystemEntry.clear().unwrap();
    SystemEntry.clear().unwrap();
    assert_eq!(SystemEntry.read(), Ok(None));
}
