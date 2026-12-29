"""Eigener Bestand an Gegenständen und die Vorlagen daraus."""

import json
import sqlite3
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from . import db


Weather = Literal["cold", "warm"]


class Quantity(BaseModel):
    """Wie viel man braucht: „amount“ Stück, mit „perDays“ je angefangene so viele Tage."""

    amount: int = Field(ge=1, le=99)
    perDays: int | None = Field(None, ge=1, le=99)
    # Beides nur zusammen mit perDays.
    extra: int = Field(0, ge=0, le=99)
    max: int | None = Field(None, ge=1, le=99)


def dump_quantity(quantity: Quantity | None) -> str | None:
    return quantity.model_dump_json() if quantity else None


def load_quantity(row: sqlite3.Row) -> dict | None:
    return json.loads(row["quantity"]) if row["quantity"] else None


def copy_starter(con: sqlite3.Connection, owner_id: int) -> None:
    seed = db.starter()
    con.execute("INSERT INTO templates (owner_id, name, includes_all) VALUES (?, 'Alles', 1)", (owner_id,))
    template_ids = {
        name: con.execute("INSERT INTO templates (owner_id, name) VALUES (?, ?)", (owner_id, name)).lastrowid
        for name in seed["templates"]
    }
    for item in seed["items"]:
        quantity = Quantity(**item["quantity"]) if "quantity" in item else None
        item_id = add_item(con, owner_id, item["name"], item["category"], item["perPerson"], quantity, item.get("weather"))
        con.executemany(
            "INSERT INTO template_items VALUES (?, ?)", [(template_ids[t], item_id) for t in item["templates"]]
        )


def add_item(
    con: sqlite3.Connection,
    owner_id: int,
    name: str,
    category: str,
    per_person: bool,
    quantity: Quantity | None,
    weather: Weather | None,
) -> int:
    try:
        return con.execute(
            """INSERT INTO items (owner_id, category, name, name_key, per_person, quantity, weather)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (owner_id, category, name, db.name_key(name), per_person, dump_quantity(quantity), weather),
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
