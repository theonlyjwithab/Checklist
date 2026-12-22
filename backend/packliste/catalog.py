"""Eigener Bestand an Gegenständen und die Vorlagen daraus."""

import json
import sqlite3
from functools import cache
from pathlib import Path

from fastapi import HTTPException

from . import db


@cache
def _starter() -> dict:
    return json.loads(Path(__file__).with_name("startvorlagen.json").read_text("utf-8"))


def copy_starter(con: sqlite3.Connection, owner_id: int) -> None:
    seed = _starter()
    con.execute("INSERT INTO templates (owner_id, name, includes_all) VALUES (?, 'Alles', 1)", (owner_id,))
    template_ids = {
        name: con.execute("INSERT INTO templates (owner_id, name) VALUES (?, ?)", (owner_id, name)).lastrowid
        for name in seed["templates"]
    }
    for item in seed["items"]:
        item_id = add_item(con, owner_id, item["name"], item["category"])
        con.executemany(
            "INSERT INTO template_items VALUES (?, ?)", [(template_ids[t], item_id) for t in item["templates"]]
        )


def add_item(con: sqlite3.Connection, owner_id: int, name: str, category: str) -> int:
    try:
        return con.execute(
            "INSERT INTO items (owner_id, category, name, name_key) VALUES (?, ?, ?, ?)",
            (owner_id, category, name, db.name_key(name)),
        ).lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, f"„{name}“ gibt es in {category} schon.") from None


def own_template(con: sqlite3.Connection, owner_id: int, template_id: int) -> sqlite3.Row:
    row = con.execute("SELECT * FROM templates WHERE id = ? AND owner_id = ?", (template_id, owner_id)).fetchone()
    if not row:
        raise HTTPException(404, "Diese Vorlage gibt es nicht mehr.")
    return row


def own_item(con: sqlite3.Connection, owner_id: int, item_id: int) -> sqlite3.Row:
    row = con.execute("SELECT * FROM items WHERE id = ? AND owner_id = ?", (item_id, owner_id)).fetchone()
    if not row:
        raise HTTPException(404, "Diesen Gegenstand gibt es nicht mehr.")
    return row


def items_of_templates(con: sqlite3.Connection, owner_id: int, templates: list[sqlite3.Row]) -> list[sqlite3.Row]:
    """Gegenstände aller Vorlagen, jeder nur einmal."""
    if any(t["includes_all"] for t in templates):
        return con.execute("SELECT * FROM items WHERE owner_id = ? ORDER BY id", (owner_id,)).fetchall()
    marks = ",".join("?" * len(templates))
    return con.execute(
        f"""SELECT * FROM items WHERE owner_id = ?
            AND id IN (SELECT item_id FROM template_items WHERE template_id IN ({marks})) ORDER BY id""",
        (owner_id, *(t["id"] for t in templates)),
    ).fetchall()
