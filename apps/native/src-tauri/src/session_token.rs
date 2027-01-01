//! Ein einziger Eintrag im Schluesselspeicher des Betriebssystems: das Erneuerungstoken der Anmeldung.

/// Der Schluesselspeicher fehlt, ist gesperrt oder lehnt ab.
#[derive(Debug, PartialEq)]
pub struct Unavailable;

pub trait Entry {
    fn read(&self) -> Result<Option<String>, Unavailable>;
    fn write(&self, token: &str) -> Result<(), Unavailable>;
    /// Gelingt auch, wenn nichts gespeichert war.
    fn clear(&self) -> Result<(), Unavailable>;
}

#[cfg(desktop)]
mod system {
    use super::{Entry, Unavailable};

    const SERVICE: &str = "de.playerboard.vereinsfunk";
    const ACCOUNT: &str = "refresh-token";

    pub struct SystemEntry;

    /// Die Meldung des Systems faellt weg, damit nie ein Wert in einem Fehler landet.
    pub fn outcome<T>(result: keyring::Result<T>) -> Result<Option<T>, Unavailable> {
        match result {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(Unavailable),
        }
    }

    fn entry() -> Result<keyring::Entry, Unavailable> {
        keyring::Entry::new(SERVICE, ACCOUNT).map_err(|_| Unavailable)
    }

    impl Entry for SystemEntry {
        fn read(&self) -> Result<Option<String>, Unavailable> {
            outcome(entry()?.get_password())
        }

        fn write(&self, token: &str) -> Result<(), Unavailable> {
            entry()?.set_password(token).map_err(|_| Unavailable)
        }

        fn clear(&self) -> Result<(), Unavailable> {
            outcome(entry()?.delete_credential()).map(drop)
        }
    }
}

#[cfg(mobile)]
mod system {
    use super::{Entry, Unavailable};

    /// Android und iOS folgen mit eigenem Schluesselspeicher (specs/011, Schritt 5 und 6).
    pub struct SystemEntry;

    impl Entry for SystemEntry {
        fn read(&self) -> Result<Option<String>, Unavailable> {
            Err(Unavailable)
        }

        fn write(&self, _token: &str) -> Result<(), Unavailable> {
            Err(Unavailable)
        }

        fn clear(&self) -> Result<(), Unavailable> {
            Ok(())
        }
    }
}

pub use system::SystemEntry;

#[cfg(all(test, desktop))]
#[path = "session_token_test.rs"]
mod tests;
