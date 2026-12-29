"""SQLite-Datenbank: eine Datei, private Zeilen tragen die Nummer ihres Kontos."""

import json
import os
import sqlite3
import unicodedata
from collections.abc import Iterator
from contextlib import contextmanager
from functools import cache
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    device TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_failures (
    ip TEXT NOT NULL,
    name_key TEXT NOT NULL,
    at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_failures_ip ON login_failures (ip, at);
-- Einmal-Links: Einladung (ohne Konto) oder neues Passwort (für ein Konto).
CREATE TABLE IF NOT EXISTS links (
    id INTEGER PRIMARY KEY,
    code_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
    note TEXT NOT NULL DEFAULT '',
    user_id INTEGER REFERENCES users ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY,
    at INTEGER NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    -- Auf geteilten Listen bringt das jeder selbst mit.
    per_person INTEGER NOT NULL DEFAULT 0,
    -- Mengenregel als JSON (catalog.Quantity); die App rechnet daraus mit den Tagen der Liste.
    quantity TEXT,
    -- Nur bei diesem Wetter nötig; leer = immer.
    weather TEXT CHECK (weather IN ('cold', 'warm')),
    UNIQUE (owner_id, category, name_key)
);
CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    includes_all INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS templates_owner ON templates (owner_id);
CREATE TABLE IF NOT EXISTS template_items (
    template_id INTEGER NOT NULL REFERENCES templates ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES items ON DELETE CASCADE,
    PRIMARY KEY (template_id, item_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS template_items_item ON template_items (item_id);

CREATE TABLE IF NOT EXISTS lists (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    title TEXT NOT NULL,
    template_names TEXT NOT NULL,
    days INTEGER,
    -- Blendet aus, was nur bei anderem Wetter nötig ist; leer = alles zeigen.
    weather TEXT CHECK (weather IN ('cold', 'warm')),
    share_token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS list_members (
    list_id INTEGER NOT NULL REFERENCES lists ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (list_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS list_members_user ON list_members (user_id);
CREATE TABLE IF NOT EXISTS list_items (
    id INTEGER PRIMARY KEY,
    list_id INTEGER NOT NULL REFERENCES lists ON DELETE CASCADE,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    -- Bringt jeder selbst mit, oder eine bestimmte Person, oder (beides leer) irgendwer für alle.
    per_person INTEGER NOT NULL DEFAULT 0,
    person_id INTEGER REFERENCES users ON DELETE SET NULL,
    quantity TEXT,
    weather TEXT CHECK (weather IN ('cold', 'warm')),
    -- Der gemeinsame Haken; bei per_person zählen stattdessen die Zeilen in list_checks.
    checked INTEGER NOT NULL DEFAULT 0,
    -- Getrennt von checked: Löscht jemand sein Konto, bleibt der Haken.
    checked_by INTEGER REFERENCES users ON DELETE SET NULL,
    UNIQUE (list_id, category, name_key)
);
CREATE TABLE IF NOT EXISTS list_checks (
    item_id INTEGER NOT NULL REFERENCES list_items ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (item_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS list_checks_user ON list_checks (user_id);
"""


def name_key(name: str) -> str:
    """Schlüssel für den Vergleich ohne Groß- und Kleinschreibung, auch bei Umlauten."""
    return unicodedata.normalize("NFKC", name).strip().casefold()


@cache
def starter() -> dict:
    """Vorlagen und Gegenstände, mit denen jedes Konto beginnt."""
    return json.loads(Path(__file__).with_name("startvorlagen.json").read_text("utf-8"))


def _connect() -> sqlite3.Connection:
    path = Path(os.environ.get("PACKLISTE_DB", "data/packliste.db"))
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def _upgrade(con: sqlite3.Connection) -> None:
    """Ergänzt Datenbanken aus älteren Fassungen."""
    con.execute("BEGIN IMMEDIATE")
    try:
        for table, column, definition in (
            ("items", "per_person", "INTEGER NOT NULL DEFAULT 0"),
            ("list_items", "per_person", "INTEGER NOT NULL DEFAULT 0"),
            ("list_items", "person_id", "INTEGER REFERENCES users ON DELETE SET NULL"),
            ("lists", "days", "INTEGER"),
            ("items", "quantity", "TEXT"),
            ("list_items", "quantity", "TEXT"),
            ("lists", "weather", "TEXT CHECK (weather IN ('cold', 'warm'))"),
            ("items", "weather", "TEXT CHECK (weather IN ('cold', 'warm'))"),
            ("list_items", "weather", "TEXT CHECK (weather IN ('cold', 'warm'))"),
        ):
            if any(c["name"] == column for c in con.execute(f"PRAGMA table_info({table})")):
                continue
            con.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
            if table != "lists" and column in ("quantity", "weather"):
                # Auf laufenden Listen wirkt beides erst, wenn jemand Tage oder Wetter angibt.
                encode = json.dumps if column == "quantity" else str
                con.executemany(
                    f"UPDATE {table} SET {column} = ? WHERE category = ? AND name_key = ?",
                    [
                        (encode(i[column]), i["category"], name_key(i["name"]))
                        for i in starter()["items"]
                        if column in i
                    ],
                )
            if (table, column) == ("items", "per_person"):
                con.executemany(
                    "UPDATE items SET per_person = 1 WHERE category = ? AND name_key = ?",
                    [(i["category"], name_key(i["name"])) for i in starter()["items"] if i["perPerson"]],
                )
    except BaseException:
        con.execute("ROLLBACK")
        raise
    con.execute("COMMIT")


def init() -> None:
    con = _connect()
    try:
        con.execute("PRAGMA journal_mode = WAL")
        con.executescript(SCHEMA)
        _upgrade(con)
    finally:
        con.close()


@contextmanager
def read() -> Iterator[sqlite3.Connection]:
    con = _connect()
    try:
        yield con
    finally:
        con.close()


@contextmanager
def write() -> Iterator[sqlite3.Connection]:
    """Eine Transaktion: Bei einem Fehler bleibt nichts Halbes zurück."""
    con = _connect()
    try:
        con.execute("BEGIN IMMEDIATE")
        try:
            yield con
        except BaseException:
            con.execute("ROLLBACK")
            raise
        con.execute("COMMIT")
    finally:
        con.close()
