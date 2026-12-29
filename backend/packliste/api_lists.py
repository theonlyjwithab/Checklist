"""Packlisten: starten, gemeinsam abhaken und per Link teilen.

Fremde Listen wirken wie nicht vorhanden (404).
"""

import json
import secrets
import sqlite3
import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import catalog, db, events
from .auth import CurrentUser, text

router = APIRouter(prefix="/lists")


class ListBody(BaseModel):
    title: text(80)
    # So viele Tage ist man weg, für die Mengenregeln.
    days: int | None = Field(None, ge=1, le=365)
    weather: catalog.Weather | None = None


class NewList(ListBody):
    templateIds: list[int] = []


class Checked(BaseModel):
    checked: bool


class Who(BaseModel):
    """Wer etwas mitbringt: jeder selbst, eine bestimmte Person oder (ohne Angabe) irgendwer für alle."""

    perPerson: bool = False
    personId: int | None = None


class NewListItem(Who):
    name: text(80)
    category: text(40)
    quantity: catalog.Quantity | None = None


class Assignment(Who):
    itemIds: list[int]


class Join(BaseModel):
    token: str


# Was zum Wetter der Liste passt; alles Übrige ist ausgeblendet und zählt nicht mit.
FITS = "(l.weather IS NULL OR i.weather IS NULL OR i.weather = l.weather)"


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


def _person(con: sqlite3.Connection, list_id: int, who: Who) -> int | None:
    if who.perPerson or who.personId is None:
        return None
    if who.personId not in _member_ids(con, list_id):
        raise HTTPException(409, "Diese Person packt nicht mehr mit.")
    return who.personId


def _summary(con: sqlite3.Connection, row: sqlite3.Row, user_id: int) -> dict:
    """„packed“ zählt aus Sicht der Person: Gemeinsames und das, was sie selbst eingepackt hat."""
    total, packed = con.execute(
        f"""SELECT count(*), coalesce(sum(CASE WHEN i.per_person THEN c.user_id IS NOT NULL ELSE i.checked END), 0)
            FROM lists l JOIN list_items i ON i.list_id = l.id AND {FITS}
            LEFT JOIN list_checks c ON c.item_id = i.id AND c.user_id = ?
            WHERE l.id = ?""",
        (user_id, row["id"]),
    ).fetchone()
    # Zu jeder Person: was jeder selbst mitbringt und was ihr zugeteilt ist.
    members = con.execute(
        f"""SELECT u.id, u.name, count(i.id) AS own_total,
                  coalesce(sum(CASE WHEN i.per_person THEN c.user_id IS NOT NULL ELSE i.checked END), 0) AS own_packed
           FROM lists l JOIN list_members m ON m.list_id = l.id JOIN users u ON u.id = m.user_id
           LEFT JOIN list_items i ON i.list_id = l.id AND (i.per_person OR i.person_id = u.id) AND {FITS}
           LEFT JOIN list_checks c ON c.item_id = i.id AND c.user_id = u.id
           WHERE l.id = ? GROUP BY u.id""",
        (row["id"],),
    ).fetchall()
    return {
        "id": str(row["id"]),
        "title": row["title"],
        "templateNames": json.loads(row["template_names"]),
        "createdAt": row["created_at"],
        "days": row["days"],
        "weather": row["weather"],
        "total": total,
        "packed": packed,
        "members": sorted(
            (
                {
                    "id": str(m["id"]),
                    "name": m["name"],
                    "isOwner": m["id"] == row["owner_id"],
                    "ownTotal": m["own_total"],
                    "ownPacked": m["own_packed"],
                }
                for m in members
            ),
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
        return [_summary(con, r, me.id) for r in rows]


@router.post("")
def create_list(body: NewList, me: CurrentUser) -> dict:
    with db.write() as con:
        templates = [catalog.own_template(con, me.id, t) for t in dict.fromkeys(body.templateIds)]
        items = catalog.items_of_templates(con, me.id, templates)
        list_id = con.execute(
            """INSERT INTO lists (owner_id, title, days, weather, template_names, share_token, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                me.id,
                body.title,
                body.days,
                body.weather,
                json.dumps([t["name"] for t in templates]),
                secrets.token_urlsafe(24),
                int(time.time()),
            ),
        ).lastrowid
        con.execute("INSERT INTO list_members VALUES (?, ?)", (list_id, me.id))
        con.executemany(
            """INSERT INTO list_items (list_id, category, name, name_key, per_person, quantity, weather)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            [
                (list_id, i["category"], i["name"], i["name_key"], i["per_person"], i["quantity"], i["weather"])
                for i in items
            ],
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
            f"""SELECT i.*, u.name AS by_name FROM lists l JOIN list_items i ON i.list_id = l.id AND {FITS}
                LEFT JOIN users u ON u.id = i.checked_by WHERE l.id = ? ORDER BY i.id""",
            (list_id,),
        ).fetchall()
        own_checks: dict[int, list[sqlite3.Row]] = {}
        for check in con.execute(
            """SELECT c.item_id, u.id, u.name FROM list_checks c JOIN list_items i ON i.id = c.item_id
               JOIN users u ON u.id = c.user_id WHERE i.list_id = ? ORDER BY u.name_key""",
            (list_id,),
        ):
            own_checks.setdefault(check["item_id"], []).append(check)
        summary = _summary(con, row, me.id)

    def checks(item: sqlite3.Row) -> dict:
        if item["per_person"]:
            people = own_checks.get(item["id"], [])
            return {"checked": any(p["id"] == me.id for p in people), "checkedBy": [p["name"] for p in people]}
        return {"checked": bool(item["checked"]), "checkedBy": [item["by_name"]] if item["by_name"] else []}

    return summary | {
        "items": [
            {
                "id": str(i["id"]),
                "name": i["name"],
                "category": i["category"],
                "perPerson": bool(i["per_person"]),
                "personId": str(i["person_id"]) if i["person_id"] else None,
                "quantity": catalog.load_quantity(i),
            }
            | checks(i)
            for i in items
        ]
    }


@router.put("/{list_id}", status_code=204)
def update_list(list_id: int, body: ListBody, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        con.execute(
            "UPDATE lists SET title = ?, days = ?, weather = ? WHERE id = ?",
            (body.title, body.days, body.weather, list_id),
        )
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
        con.execute("DELETE FROM list_checks WHERE item_id IN (SELECT id FROM list_items WHERE list_id = ?)", (list_id,))
        members = _member_ids(con, list_id)
    events.publish(members)


@router.post("/{list_id}/items", status_code=204)
def add_list_item(list_id: int, body: NewListItem, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        person = _person(con, list_id, body)
        # Steht es wegen des Wetters nur ausgeblendet auf der Liste, kommt es wieder zum Vorschein.
        shown = con.execute(
            f"""UPDATE list_items SET weather = NULL WHERE id IN (
                  SELECT i.id FROM lists l JOIN list_items i ON i.list_id = l.id
                  WHERE l.id = ? AND i.category = ? AND i.name_key = ? AND NOT {FITS})""",
            (list_id, body.category, db.name_key(body.name)),
        ).rowcount
        if not shown:
            _insert_item(con, list_id, body, person)
        members = _member_ids(con, list_id)
    events.publish(members)


def _insert_item(con: sqlite3.Connection, list_id: int, body: NewListItem, person: int | None) -> None:
    try:
        con.execute(
            """INSERT INTO list_items (list_id, category, name, name_key, per_person, person_id, quantity)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                list_id,
                body.category,
                body.name,
                db.name_key(body.name),
                body.perPerson,
                person,
                catalog.dump_quantity(body.quantity),
            ),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(409, f"„{body.name}“ steht schon auf der Liste.") from None


@router.put("/{list_id}/items/{item_id}", status_code=204)
def set_checked(list_id: int, item_id: int, body: Checked, me: CurrentUser) -> None:
    with db.write() as con:
        _my_list(con, me.id, list_id)
        item = con.execute("SELECT * FROM list_items WHERE id = ? AND list_id = ?", (item_id, list_id)).fetchone()
        if not item:
            raise HTTPException(404, "Diesen Gegenstand gibt es nicht mehr.")
        if not item["per_person"]:
            con.execute(
                "UPDATE list_items SET checked = ?, checked_by = ? WHERE id = ?",
                (body.checked, me.id if body.checked else None, item_id),
            )
        elif body.checked:
            con.execute("INSERT OR IGNORE INTO list_checks VALUES (?, ?)", (item_id, me.id))
        else:
            con.execute("DELETE FROM list_checks WHERE item_id = ? AND user_id = ?", (item_id, me.id))
        members = _member_ids(con, list_id)
    events.publish(members)


@router.put("/{list_id}/who", status_code=204)
def set_who(list_id: int, body: Assignment, me: CurrentUser) -> None:
    """Legt fest, wer etwas mitbringt. Schon gesetzte Haken gehen dabei nicht verloren."""
    with db.write() as con:
        _my_list(con, me.id, list_id)
        person = _person(con, list_id, body)
        for item_id in set(body.itemIds):
            con.execute("UPDATE list_items SET person_id = ? WHERE id = ? AND list_id = ?", (person, item_id, list_id))
            item = con.execute(
                "SELECT * FROM list_items WHERE id = ? AND list_id = ? AND per_person <> ?",
                (item_id, list_id, body.perPerson),
            ).fetchone()
            if not item:
                continue
            if body.perPerson:
                checked_by = None
                if item["checked_by"]:
                    con.execute("INSERT OR IGNORE INTO list_checks VALUES (?, ?)", (item_id, item["checked_by"]))
            else:
                first = con.execute("SELECT user_id FROM list_checks WHERE item_id = ?", (item_id,)).fetchone()
                checked_by = first["user_id"] if first else None
                con.execute("DELETE FROM list_checks WHERE item_id = ?", (item_id,))
            con.execute(
                "UPDATE list_items SET per_person = ?, checked = ?, checked_by = ? WHERE id = ?",
                (body.perPerson, checked_by is not None, checked_by, item_id),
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
        con.execute(
            "DELETE FROM list_checks WHERE user_id = ? AND item_id IN (SELECT id FROM list_items WHERE list_id = ?)",
            (user_id, list_id),
        )
        con.execute("UPDATE list_items SET person_id = NULL WHERE person_id = ? AND list_id = ?", (user_id, list_id))
        if user_id != me.id:
            # Neuer Link, damit die entfernte Person nicht wieder beitreten kann.
            con.execute("UPDATE lists SET share_token = ? WHERE id = ?", (secrets.token_urlsafe(24), list_id))
    events.publish(members)
