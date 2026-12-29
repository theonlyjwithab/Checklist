"""Schnittstelle für Gegenstände und Vorlagen des eigenen Kontos."""

import sqlite3

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import catalog, db
from .auth import CurrentUser, text

router = APIRouter()


class ItemBody(BaseModel):
    name: text(80)
    category: text(40)
    # Auf geteilten Listen bringt das jeder selbst mit.
    perPerson: bool = False
    quantity: catalog.Quantity | None = None
    weather: catalog.Weather | None = None


class NewItem(ItemBody):
    templateIds: list[int] = []


class ItemChange(ItemBody):
    # Ohne Angabe bleiben die Vorlagen, wie sie sind.
    templateIds: list[int] | None = None


class TemplateName(BaseModel):
    name: text(40)


class NewTemplate(TemplateName):
    baseId: int | None = None


def _put_in_templates(con: sqlite3.Connection, owner_id: int, item_id: int, template_ids: list[int]) -> None:
    for template_id in set(template_ids):
        if not catalog.own_template(con, owner_id, template_id)["includes_all"]:
            con.execute("INSERT INTO template_items VALUES (?, ?)", (template_id, item_id))


@router.get("/catalog")
def get_catalog(me: CurrentUser) -> dict:
    with db.read() as con:
        items = con.execute("SELECT * FROM items WHERE owner_id = ? ORDER BY id", (me.id,)).fetchall()
        templates = con.execute("SELECT * FROM templates WHERE owner_id = ? ORDER BY id", (me.id,)).fetchall()
        links = con.execute(
            """SELECT ti.* FROM template_items ti JOIN templates t ON t.id = ti.template_id
               WHERE t.owner_id = ?""",
            (me.id,),
        ).fetchall()
    item_ids: dict[int, list[str]] = {}
    for link in links:
        item_ids.setdefault(link["template_id"], []).append(str(link["item_id"]))
    return {
        "items": [
            {
                "id": str(i["id"]),
                "name": i["name"],
                "category": i["category"],
                "perPerson": bool(i["per_person"]),
                "quantity": catalog.load_quantity(i),
                "weather": i["weather"],
            }
            for i in items
        ],
        "templates": [
            {
                "id": str(t["id"]),
                "name": t["name"],
                "includesAll": bool(t["includes_all"]),
                "itemIds": item_ids.get(t["id"], []),
            }
            for t in templates
        ],
    }


@router.post("/items", status_code=204)
def add_item(body: NewItem, me: CurrentUser) -> None:
    with db.write() as con:
        item_id = catalog.add_item(con, me.id, body.name, body.category, body.perPerson, body.quantity, body.weather)
        _put_in_templates(con, me.id, item_id, body.templateIds)


@router.put("/items/{item_id}", status_code=204)
def update_item(item_id: int, body: ItemChange, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_item(con, me.id, item_id)
        try:
            con.execute(
                """UPDATE items SET name = ?, name_key = ?, category = ?, per_person = ?, quantity = ?, weather = ?
                   WHERE id = ?""",
                (
                    body.name,
                    db.name_key(body.name),
                    body.category,
                    body.perPerson,
                    catalog.dump_quantity(body.quantity),
                    body.weather,
                    item_id,
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, f"„{body.name}“ gibt es in {body.category} schon.") from None
        if body.templateIds is not None:
            con.execute("DELETE FROM template_items WHERE item_id = ?", (item_id,))
            _put_in_templates(con, me.id, item_id, body.templateIds)


@router.delete("/items/{item_id}", status_code=204)
def delete_item(item_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_item(con, me.id, item_id)
        con.execute("DELETE FROM items WHERE id = ?", (item_id,))


@router.post("/templates")
def create_template(body: NewTemplate, me: CurrentUser) -> dict:
    with db.write() as con:
        items = []
        if body.baseId is not None:
            items = catalog.items_of_templates(con, me.id, [catalog.own_template(con, me.id, body.baseId)])
        template_id = con.execute(
            "INSERT INTO templates (owner_id, name) VALUES (?, ?)", (me.id, body.name)
        ).lastrowid
        con.executemany("INSERT INTO template_items VALUES (?, ?)", [(template_id, i["id"]) for i in items])
    return {"id": str(template_id)}


@router.put("/templates/{template_id}", status_code=204)
def rename_template(template_id: int, body: TemplateName, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_template(con, me.id, template_id)
        con.execute("UPDATE templates SET name = ? WHERE id = ?", (body.name, template_id))


@router.delete("/templates/{template_id}", status_code=204)
def delete_template(template_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_template(con, me.id, template_id)
        con.execute("DELETE FROM templates WHERE id = ?", (template_id,))


@router.put("/templates/{template_id}/items/{item_id}", status_code=204)
def include_item(template_id: int, item_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_template(con, me.id, template_id)
        catalog.own_item(con, me.id, item_id)
        con.execute("INSERT OR IGNORE INTO template_items VALUES (?, ?)", (template_id, item_id))


@router.delete("/templates/{template_id}/items/{item_id}", status_code=204)
def exclude_item(template_id: int, item_id: int, me: CurrentUser) -> None:
    with db.write() as con:
        catalog.own_template(con, me.id, template_id)
        con.execute("DELETE FROM template_items WHERE template_id = ? AND item_id = ?", (template_id, item_id))
