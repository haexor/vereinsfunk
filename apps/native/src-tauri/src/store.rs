//! Unverschluesselte SQLite-Datei fuer das, was auf dem Geraet liegt (specs/011, research.md 3). Nie fuer Token.

use crate::store_migrations::{MIGRATIONS, PERSONAL_TABLES};
use rusqlite::{Connection, ErrorCode};
use std::{collections::HashMap, fs, path::Path, time::Duration};

pub struct Store(Connection);

impl Store {
    /// Oeffnet die Datei und bringt sie auf den neuesten Stand. Eine beschaedigte wird verworfen und neu angelegt.
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        match Self::try_open(path) {
            Err(error) if is_damaged(&error) => {
                for suffix in ["", "-journal", "-wal", "-shm"] {
                    let mut file = path.as_os_str().to_owned();
                    file.push(suffix);
                    let _ = fs::remove_file(file);
                }
                Self::try_open(path)
            }
            result => result,
        }
    }

    fn try_open(path: &Path) -> rusqlite::Result<Self> {
        let mut connection = Connection::open(path)?;
        connection.busy_timeout(Duration::from_secs(2))?;
        // Geloeschtes wird ueberschrieben, damit nach dem Abmelden nichts in der Datei zurueckbleibt.
        connection.pragma_update_and_check(None, "secure_delete", true, |_| Ok(()))?;
        let check: String = connection.query_row("pragma quick_check(1)", [], |row| row.get(0))?;
        if check != "ok" {
            return Err(damaged());
        }
        let version: usize = connection.query_row("pragma user_version", [], |row| row.get(0))?;
        for (index, migration) in MIGRATIONS.iter().enumerate().skip(version) {
            let transaction = connection.transaction()?;
            transaction.execute_batch(migration)?;
            transaction.pragma_update(None, "user_version", index + 1)?;
            transaction.commit()?;
        }
        Ok(Self(connection))
    }

    pub fn values(&self) -> rusqlite::Result<HashMap<String, String>> {
        let mut statement = self.0.prepare("select key, value from device_values")?;
        let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        rows.collect()
    }

    pub fn set(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.0
            .execute(
                "insert into device_values (key, value) values (?1, ?2) on conflict (key) do update set value = excluded.value",
                [key, value],
            )
            .map(drop)
    }

    pub fn remove(&self, key: &str) -> rusqlite::Result<()> {
        self.0
            .execute("delete from device_values where key = ?1", [key])
            .map(drop)
    }

    pub fn clear(&mut self) -> rusqlite::Result<()> {
        let transaction = self.0.transaction()?;
        for table in PERSONAL_TABLES {
            transaction.execute(&format!("delete from {table}"), [])?;
        }
        transaction.commit()
    }
}

fn damaged() -> rusqlite::Error {
    rusqlite::Error::SqliteFailure(
        rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
        None,
    )
}

fn is_damaged(error: &rusqlite::Error) -> bool {
    matches!(
        error.sqlite_error_code(),
        Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
    )
}

#[cfg(test)]
#[path = "store_test.rs"]
mod tests;
