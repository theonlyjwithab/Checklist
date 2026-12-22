"""Kontoverwaltung für Admins. In fremde Vorlagen oder Listen schauen sie damit nicht."""

import secrets
import sqlite3
import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from . import auth, db, events
from .auth import CurrentAdmin

INVITE_SECONDS = 7 * 24 * 3600
RESET_SECONDS = 24 * 3600

router = APIRouter(prefix="/admin", dependencies=[Depends(auth.current_admin)])


class NewInvite(BaseModel):
    note: auth.text(40)


class AccountChange(BaseModel):
    status: Literal["active", "disabled"] | None = None
    role: Literal["admin", "user"] | None = None


def _create_link(con: sqlite3.Connection, kind: str, seconds: int, note: str = "", user_id: int | None = None) -> str:
    code, now = secrets.token_urlsafe(24), int(time.time())
    con.execute("DELETE FROM links WHERE expires_at <= ?", (now,))
    con.execute(
        "INSERT INTO links (code_hash, kind, note, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
        (auth.digest(code), kind, note, user_id, now, now + seconds),
    )
    return code


def _find_user(con: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    row = con.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Dieses Konto gibt es nicht mehr.")
    return row


@router.get("/invites")
def invites() -> list[dict]:
    with db.read() as con:
        rows = con.execute(
            "SELECT * FROM links WHERE kind = 'invite' AND expires_at > ? ORDER BY id DESC", (int(time.time()),)
        ).fetchall()
    return [{"id": str(r["id"]), "note": r["note"], "expiresAt": r["expires_at"]} for r in rows]


@router.post("/invites")
def create_invite(body: NewInvite, me: CurrentAdmin) -> dict:
    """Der Code ist nur in dieser Antwort lesbar, gespeichert wird sein Hash."""
    with db.write() as con:
        code = _create_link(con, "invite", INVITE_SECONDS, note=body.note)
        auth.audit(con, me.name, "Einladung erstellt", body.note)
    return {"code": code}


@router.delete("/invites/{invite_id}", status_code=204)
def delete_invite(invite_id: int, me: CurrentAdmin) -> None:
    with db.write() as con:
        row = con.execute("DELETE FROM links WHERE id = ? AND kind = 'invite' RETURNING note", (invite_id,)).fetchone()
        if row:
            auth.audit(con, me.name, "Einladung zurückgezogen", row["note"])


@router.get("/accounts")
def accounts() -> list[dict]:
    with db.read() as con:
        rows = con.execute("SELECT * FROM users ORDER BY name_key").fetchall()
    return [
        {"id": str(r["id"]), "name": r["name"], "role": r["role"], "status": r["status"], "createdAt": r["created_at"]}
        for r in rows
    ]


@router.patch("/accounts/{user_id}", status_code=204)
def change_account(user_id: int, body: AccountChange, me: CurrentAdmin) -> None:
    if user_id == me.id:
        raise HTTPException(409, "Dein eigenes Konto kannst du hier nicht ändern.")
    with db.write() as con:
        user = _find_user(con, user_id)
        if body.status and body.status != user["status"]:
            con.execute("UPDATE users SET status = ? WHERE id = ?", (body.status, user_id))
            if body.status == "disabled":
                con.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
            auth.audit(con, me.name, "Gesperrt" if body.status == "disabled" else "Entsperrt", user["name"])
        if body.role and body.role != user["role"]:
            con.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id))
            auth.audit(con, me.name, "Zum Admin gemacht" if body.role == "admin" else "Admin entzogen", user["name"])
        auth.keep_one_admin(con)
    events.publish([user_id])


@router.post("/accounts/{user_id}/reset")
def create_reset(user_id: int, me: CurrentAdmin) -> dict:
    with db.write() as con:
        user = _find_user(con, user_id)
        con.execute("DELETE FROM links WHERE user_id = ?", (user_id,))
        code = _create_link(con, "reset", RESET_SECONDS, user_id=user_id)
        auth.audit(con, me.name, "Passwort-Link erstellt", user["name"])
    return {"code": code}


@router.get("/audit")
def audit() -> list[dict]:
    with db.read() as con:
        rows = con.execute("SELECT * FROM audit ORDER BY id DESC LIMIT 100").fetchall()
    return [dict(r) | {"id": str(r["id"])} for r in rows]
