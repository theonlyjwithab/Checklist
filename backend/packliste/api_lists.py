"""Packlisten: starten, gemeinsam abhaken und per Link teilen.

Fremde Listen wirken wie nicht vorhanden (404).
"""

import json
import secrets
import sqlite3
import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import catalog, db, events
from .auth import CurrentUser, text

router = APIRouter(prefix="/lists")


class Title(BaseModel):
    title: text(80)


class NewList(Title):
    templateIds: list[int] = []


class Checked(BaseModel):
    checked: bool


class NewListItem(BaseModel):
    name: text(80)
    category: text(40)


class Join(BaseModel):
    token: str


def _my_list(con: sqlite3.Connection, user_id: int, list_id: int, *, owner: bool = False) -> sqlite3.Row:
    row = con.execute(
        "SELECT l.* FROM lists l JOIN list_members m ON m.list_id = l.id WHERE l.id = ? AND m.user_id = ?",
        (list_id, user_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Diese Packliste gibt es nicht mehr.")
    if owner and row["owner_id"] != user_id:
        raise HTTPException(403, "Das darf nur, wer die Liste erstellt hat.")
    return row


def _member_ids(con: sqlite3.Connection, list_id: int) -> list[int]:
    return [r[0] for r in con.execute("SELECT user_id FROM list_members WHERE list_id = ?", (list_id,))]


def _summary(con: sqlite3.Connection, row: sqlite3.Row) -> dict:
    total, packed = con.execute(
        "SELECT count(*), coalesce(sum(checked), 0) FROM list_items WHERE list_id = ?", (row["id"],)
    ).fetchone()
    members = con.execute(
        "SELECT u.id, u.name FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ?", (row["id"],)
    ).fetchall()
    return {
        "id": str(row["id"]),
        "title": row["title"],
        "templateNames": json.loads(row["template_names"]),
        "createdAt": row["created_at"],
        "total": total,
        "packed": packed,
        "members": sorted(
            ({"id": str(m["id"]), "name": m["name"], "isOwner": m["id"] == row["owner_id"]} for m in members),
            key=lambda m: (not m["isOwner"], m["name"].casefold()),
        ),
    }


@router.get("")
def get_lists(me: CurrentUser) -> list[dict]:
    with db.read() as con:
        rows = con.execute(
            """SELECT l.* FROM lists l JOIN list_members m ON m.list_id = l.id
               WHERE m.user_id = ? ORDER BY l.id DESC""",
            (me.id,),
        ).fetchall()
        return [_summary(con, r) for r in rows]


@router.post("")
def create_list(body: NewList, me: CurrentUser) -> dict:
    with db.write() as con:
        templates = [catalog.own_template(con, me.id, t) for t in dict.fromkeys(body.templateIds)]
        items = catalog.items_of_templates(con, me.id, templates)
        list_id = con.execute(
            "INSERT INTO lists (owner_id, title, template_names, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
            (me.id, body.title, json.dumps([t["name"] for t in templates]), secrets.token_urlsafe(24), int(time.time())),
        ).lastrowid
        con.execute("INSERT INTO list_members VALUES (?, ?)", (list_id, me.id))
        con.executemany(
            "INSERT INTO list_items (list_id, category, name, name_key) VALUES (?, ?, ?, ?)",
            [(list_id, i["category"], i["name"], i["name_key"]) for i in items],
        )
    events.publish([me.id])
    return {"id": str(list_id)}


@router.post("/join")
def join(body: Join, me: CurrentUser) -> dict:
    with db.write() as con:
        row = con.execute("SELECT id FROM lists WHERE share_token = ?", (body.token,)).fetchone()
        if not row:
            raise HTTPException(404, "Dieser Link ist nicht mehr gültig.")
        con.execute("INSERT OR IGNORE INTO list_members VALUES (?, ?)", (row["id"], me.id))
        members = _member_ids(con, row["id"])
    events.publish(members)
    return {"id": str(row["id"])}


@router.get("/{list_id}")
def get_list(list_id: int, me: CurrentUser) -> dict:
    with db.read() as con:
        row = _my_list(con, me.id, list_id)
        items = con.execute(
            """SELECT i.*, u.name AS by_name FROM list_items i LEFT JOIN users u ON u.id = i.checked_by
               WHERE i.list_id = ? ORDER BY i.id""",
            (list_id,),
        ).fetchall()
        summary = _summary(con, row)
    return summary | {
        "items": [
            {
                "id": str(i["id"]),
                "name": i["name"],
                "category": i["category"],
                "checked": bool(i["checked"]),
                "checkedBy": i["by_name"],
            }
            for i in items
        ]
    }


@router.put("/{list_id}", status_code=204)
def rename_list(list_id: int, body: Title, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        con.execute("UPDATE lists SET title = ? WHERE id = ?", (body.title, list_id))
        members = _member_ids(con, list_id)
    events.publish(members)


@router.delete("/{list_id}", status_code=204)
def delete_list(list_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id, owner=True)
        members = _member_ids(con, list_id)
        con.execute("DELETE FROM lists WHERE id = ?", (list_id,))
    events.publish(members)


@router.post("/{list_id}/reset", status_code=204)
def reset_list(list_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        con.execute("UPDATE list_items SET checked = 0, checked_by = NULL WHERE list_id = ?", (list_id,))
        members = _member_ids(con, list_id)
    events.publish(members)


@router.post("/{list_id}/items", status_code=204)
def add_list_item(list_id: int, body: NewListItem, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        try:
            con.execute(
                "INSERT INTO list_items (list_id, category, name, name_key) VALUES (?, ?, ?, ?)",
                (list_id, body.category, body.name, db.name_key(body.name)),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, f"„{body.name}“ steht schon auf der Liste.") from None
        members = _member_ids(con, list_id)
    events.publish(members)


@router.put("/{list_id}/items/{item_id}", status_code=204)
def set_checked(list_id: int, item_id: int, body: Checked, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        con.execute(
            "UPDATE list_items SET checked = ?, checked_by = ? WHERE id = ? AND list_id = ?",
            (body.checked, me.id if body.checked else None, item_id, list_id),
        )
        members = _member_ids(con, list_id)
    events.publish(members)


@router.delete("/{list_id}/items/{item_id}", status_code=204)
def remove_list_item(list_id: int, item_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        con.execute("DELETE FROM list_items WHERE id = ? AND list_id = ?", (item_id, list_id))
        members = _member_ids(con, list_id)
    events.publish(members)


@router.get("/{list_id}/share")
def share_token(list_id: int, me: CurrentUser) -> dict:
    with db.read() as con:
        return {"token": _my_list(con, me.id, list_id)["share_token"]}


@router.delete("/{list_id}/members/{user_id}", status_code=204)
def remove_member(list_id: int, user_id: int, me: CurrentUser) -> None:
    """Sich selbst austragen oder als Besitzer jemanden entfernen."""
    with db.write() as con:
        row = _my_list(con, me.id, list_id, owner=user_id != me.id)
        if user_id == row["owner_id"]:
            raise HTTPException(409, "Deine eigene Liste kannst du nur löschen.")
        members = _member_ids(con, list_id)
        con.execute("DELETE FROM list_members WHERE list_id = ? AND user_id = ?", (list_id, user_id))
        if user_id != me.id:
            # Neuer Link, damit die entfernte Person nicht wieder beitreten kann.
            con.execute("UPDATE lists SET share_token = ? WHERE id = ?", (secrets.token_urlsafe(24), list_id))
    events.publish(members)
