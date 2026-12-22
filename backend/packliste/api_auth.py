"""Anmelden, Registrieren per Einladung und alles rund ums eigene Konto."""

import os
import sqlite3
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from . import auth, db, events
from .auth import AnyPassword, CurrentUser, NewPassword, UserName

public = APIRouter(prefix="/auth")
router = APIRouter(prefix="/auth")


class Login(BaseModel):
    name: str
    password: AnyPassword


class SignUp(BaseModel):
    code: str
    name: UserName
    password: NewPassword


class Reset(BaseModel):
    code: str
    password: NewPassword


class ChangePassword(BaseModel):
    old: AnyPassword
    new: NewPassword


class Confirm(BaseModel):
    password: AnyPassword


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        auth.COOKIE,
        token,
        max_age=auth.SESSION_SECONDS,
        httponly=True,
        samesite="strict",
        # Nur für die lokale Entwicklung ohne HTTPS abschaltbar.
        secure=os.environ.get("PACKLISTE_INSECURE_COOKIE") != "1",
    )


def _find_link(con: sqlite3.Connection, code: str, kind: str) -> sqlite3.Row:
    row = con.execute(
        "SELECT * FROM links WHERE code_hash = ? AND kind = ? AND expires_at > ?",
        (auth.digest(code.strip()), kind, int(time.time())),
    ).fetchone()
    if not row:
        raise HTTPException(400, "Dieser Link ist nicht mehr gültig. Bitte lass dir einen neuen schicken.")
    return row


@public.post("/login", status_code=204)
def login(body: Login, request: Request, response: Response) -> None:
    user = auth.verify_password(request, body.name, body.password)
    if user["status"] != "active":
        raise HTTPException(403, "Dein Konto ist gesperrt. Wende dich an den Admin.")
    with db.write() as con:
        token = auth.create_session(con, user["id"], request)
    _set_cookie(response, token)


@public.post("/signup", status_code=204)
def signup(body: SignUp, request: Request, response: Response) -> None:
    with db.read() as con:
        _find_link(con, body.code, "invite")  # vor dem teuren Hash prüfen
    password_hash = auth.hash_password(body.password)
    with db.write() as con:
        link = _find_link(con, body.code, "invite")
        user_id = auth.create_user(con, body.name, password_hash, "user")
        con.execute("DELETE FROM links WHERE id = ?", (link["id"],))
        auth.audit(con, body.name, "Konto angelegt", body.name)
        token = auth.create_session(con, user_id, request)
    _set_cookie(response, token)


@public.post("/reset", status_code=204)
def reset(body: Reset, request: Request, response: Response) -> None:
    """Neues Passwort über einen Einmal-Link vom Admin; beendet alle alten Sitzungen."""
    with db.read() as con:
        _find_link(con, body.code, "reset")
    password_hash = auth.hash_password(body.password)
    with db.write() as con:
        link = _find_link(con, body.code, "reset")
        user = con.execute("SELECT * FROM users WHERE id = ?", (link["user_id"],)).fetchone()
        if user["status"] != "active":
            raise HTTPException(403, "Dein Konto ist gesperrt. Wende dich an den Admin.")
        con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user["id"]))
        con.execute("DELETE FROM links WHERE user_id = ?", (user["id"],))
        con.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        auth.audit(con, user["name"], "Passwort per Link neu gesetzt", user["name"])
        token = auth.create_session(con, user["id"], request)
    _set_cookie(response, token)
    events.publish([user["id"]])


@router.get("/me")
def me(me: CurrentUser) -> dict:
    return {"id": str(me.id), "name": me.name, "role": me.role}


@router.post("/logout", status_code=204)
def logout(me: CurrentUser, response: Response) -> None:
    with db.write() as con:
        con.execute("DELETE FROM sessions WHERE id = ?", (me.session_id,))
    response.delete_cookie(auth.COOKIE)
    events.publish([me.id])


@router.post("/password", status_code=204)
def change_password(body: ChangePassword, me: CurrentUser, request: Request) -> None:
    auth.verify_password(request, me.name, body.old)
    password_hash = auth.hash_password(body.new)
    with db.write() as con:
        con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, me.id))
        con.execute("DELETE FROM links WHERE user_id = ?", (me.id,))
        con.execute("DELETE FROM sessions WHERE user_id = ? AND id <> ?", (me.id, me.session_id))
    events.publish([me.id])


@router.get("/sessions")
def sessions(me: CurrentUser) -> list[dict]:
    with db.read() as con:
        rows = con.execute(
            "SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY id DESC", (me.id, int(time.time()))
        ).fetchall()
    return [
        {"id": str(r["id"]), "device": r["device"], "createdAt": r["created_at"], "current": r["id"] == me.session_id}
        for r in rows
    ]


@router.post("/logout-others", status_code=204)
def logout_others(me: CurrentUser) -> None:
    with db.write() as con:
        con.execute("DELETE FROM sessions WHERE user_id = ? AND id <> ?", (me.id, me.session_id))
    events.publish([me.id])


@router.post("/delete-account", status_code=204)
def delete_account(body: Confirm, me: CurrentUser, request: Request, response: Response) -> None:
    auth.verify_password(request, me.name, body.password)
    with db.write() as con:
        affected = [
            r[0]
            for r in con.execute(
                """SELECT DISTINCT other.user_id FROM list_members mine
                   JOIN list_members other ON other.list_id = mine.list_id WHERE mine.user_id = ?""",
                (me.id,),
            )
        ]
        con.execute("DELETE FROM users WHERE id = ?", (me.id,))
        auth.keep_one_admin(con)
        auth.audit(con, me.name, "Eigenes Konto gelöscht", me.name)
    response.delete_cookie(auth.COOKIE)
    events.publish([me.id, *affected])
