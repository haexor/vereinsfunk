use super::*;
use tempfile::tempdir;

#[test]
fn keeps_values_across_a_restart() {
    let directory = tempdir().unwrap();
    let path = directory.path().join("device.db");
    let store = Store::open(&path).unwrap();
    store.set("gruppe", "a").unwrap();
    store.set("gruppe", "b").unwrap();
    store.set("farbe", "gruen").unwrap();
    store.remove("farbe").unwrap();
    store.remove("fehlt").unwrap();
    drop(store);

    let values = Store::open(&path).unwrap().values().unwrap();
    assert_eq!(values, HashMap::from([("gruppe".into(), "b".into())]));
}

#[test]
fn records_the_schema_version() {
    let directory = tempdir().unwrap();
    let store = Store::open(&directory.path().join("device.db")).unwrap();
    let version: usize = store
        .0
        .query_row("pragma user_version", [], |row| row.get(0))
        .unwrap();
    assert_eq!(version, MIGRATIONS.len());
}

#[test]
fn clear_empties_every_table_and_leaves_nothing_in_the_file() {
    let directory = tempdir().unwrap();
    let path = directory.path().join("device.db");
    let mut store = Store::open(&path).unwrap();
    store.set("entwurf", "sehr privater Text").unwrap();
    store.clear().unwrap();

    let mut statement = store
        .0
        .prepare("select name from sqlite_master where type = 'table'")
        .unwrap();
    let tables: Vec<String> = statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    for table in tables {
        let rows: i64 = store
            .0
            .query_row(&format!("select count(*) from {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(rows, 0, "{table}");
    }
    let bytes = fs::read(&path).unwrap();
    assert!(!bytes.windows(8).any(|part| part == b"privater"));
}

#[test]
fn replaces_a_damaged_file() {
    let directory = tempdir().unwrap();
    let path = directory.path().join("device.db");
    fs::write(
        &path,
        "das ist keine Datenbank, aber lang genug fuer den Kopf einer Datei".repeat(20),
    )
    .unwrap();
    let store = Store::open(&path).unwrap();
    store.set("gruppe", "a").unwrap();
    assert_eq!(store.values().unwrap().len(), 1);
}

#[test]
fn does_not_delete_a_file_it_cannot_open() {
    let directory = tempdir().unwrap();
    assert!(Store::open(&directory.path().join("fehlt/device.db")).is_err());
}
