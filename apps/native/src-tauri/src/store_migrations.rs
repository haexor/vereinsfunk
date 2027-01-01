//! Schema der Datei auf dem Geraet. Nur anhaengen, nie aendern: Der Stand steht in `PRAGMA user_version`.

pub const MIGRATIONS: &[&str] =
    &["create table device_values (key text primary key, value text not null)"];

/// Tabellen mit Daten der Person. Abmelden leert sie alle.
pub const PERSONAL_TABLES: &[&str] = &["device_values"];
