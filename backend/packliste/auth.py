"""Konten, Passwörter, Sitzungen und Sperre gegen Durchprobieren."""

import hashlib
import secrets
import sqlite3
import threading
import time
from dataclasses import dataclass
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Cookie, Depends, HTTPException, Request
from pydantic import AfterValidator, Field, StringConstraints

from . import catalog, db

COOKIE = "packliste_session"
CSRF_HEADER = "x-requested-with"
CSRF_VALUE = "Packliste"
SESSION_SECONDS = 30 * 24 * 3600
MAX_FAILURES = 5
LOCK_SECONDS = 15 * 60

_hasher = PasswordHasher()
_dummy_hash = _hasher.hash(secrets.token_hex())
# Prüft Passwörter nacheinander, damit parallele Versuche die Sperre nicht unterlaufen.
_verify_lock = threading.Lock()


def _no_control_chars(value: str) -> str:
    if not value.isprintable():
        raise ValueError("Steuerzeichen sind nicht erlaubt")
    return value


def text(max_length: int, min_length: int = 1):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length),
        AfterValidator(_no_control_chars),
    ]


UserName = text(30, min_length=2)
NewPassword = Annotated[str, Field(min_length=12, max_length=200)]
AnyPassword = Annotated[str, Field(max_length=200)]


@dataclass(frozen=True)
class Me:
    id: int
    name: str
    role: str
    session_id: int

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "?"


def session_user(token: str | None) -> Me | None:
    """Liest Sitzung, Status und Rolle frisch, damit ein Entzug sofort wirkt."""
    if not token:
        return None
    with db.read() as con:
        row = con.execute(
            """SELECT u.id, u.name, u.role, s.id AS session_id
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'""",
            (digest(token), int(time.time())),
        ).fetchone()
    return Me(**row) if row else None


def current_user(packliste_session: Annotated[str | None, Cookie()] = None) -> Me:
    me = session_user(packliste_session)
    if not me:
        raise HTTPException(401, "Bitte melde dich an.")
    return me


CurrentUser = Annotated[Me, Depends(current_user)]


def current_admin(me: CurrentUser) -> Me:
    if not me.is_admin:
        raise HTTPException(403, "Das darf nur ein Admin.")
    return me


CurrentAdmin = Annotated[Me, Depends(current_admin)]


def verify_password(request: Request, name: str, password: str) -> sqlite3.Row:
    """Prüft ein Passwort. Gesperrt wird bei zu vielen Fehlern das Gerät, nie das Konto."""
    ip, key = client_ip(request), db.name_key(name)
    with _verify_lock:
        now = int(time.time())
        with db.read() as con:
            failures = con.execute(
                "SELECT count(*) FROM login_failures WHERE ip = ? AND at > ?", (ip, now - LOCK_SECONDS)
            ).fetchone()[0]
            user = con.execute("SELECT * FROM users WHERE name_key = ?", (key,)).fetchone()
        if failures >= MAX_FAILURES:
            raise HTTPException(429, "Zu viele Fehlversuche. Versuche es in 15 Minuten noch einmal.")
        try:
            # Auch ohne Konto rechnen, damit die Dauer nicht verrät, welche Namen es gibt.
            _hasher.verify(user["password_hash"] if user else _dummy_hash, password)
            valid = user is not None
        except (VerificationError, InvalidHashError):
            valid = False
        with db.write() as con:
            con.execute("DELETE FROM login_failures WHERE at <= ?", (now - LOCK_SECONDS,))
            if valid:
                con.execute("DELETE FROM login_failures WHERE ip = ? AND name_key = ?", (ip, key))
            else:
                con.execute("INSERT INTO login_failures VALUES (?, ?, ?)", (ip, key, now))
    if not valid:
        raise HTTPException(400, "Name oder Passwort stimmt nicht.")
    return user


def device_name(user_agent: str) -> str:
    """Grobe Beschreibung für die Geräteliste, z. B. „Chrome auf Android“."""

    def first(options: list[tuple[str, str]], default: str) -> str:
        return next((label for part, label in options if part in user_agent), default)

    browser = first(
        [("Edg", "Edge"), ("OPR/", "Opera"), ("SamsungBrowser", "Samsung Internet"),
         ("Firefox", "Firefox"), ("FxiOS", "Firefox"), ("Chrome", "Chrome"), ("CriOS", "Chrome"),
         ("Safari", "Safari")],
        "Browser",
    )
    system = first(
        [("Android", "Android"), ("iPhone", "iPhone"), ("iPad", "iPad"), ("Windows", "Windows"),
         ("Mac OS", "Mac"), ("Linux", "Linux")],
        "unbekanntem Gerät",
    )
    return f"{browser} auf {system}"


def create_session(con: sqlite3.Connection, user_id: int, request: Request) -> str:
    token, now = secrets.token_urlsafe(32), int(time.time())
    con.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    con.execute(
        "INSERT INTO sessions (token_hash, user_id, device, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
        (digest(token), user_id, device_name(request.headers.get("user-agent", "")), now, now + SESSION_SECONDS),
    )
    return token


def create_user(con: sqlite3.Connection, name: str, password_hash: str, role: str) -> int:
    """Legt ein Konto samt eigener Kopie der Startvorlagen an."""
    try:
        user_id = con.execute(
            "INSERT INTO users (name, name_key, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
            (name, db.name_key(name), password_hash, role, int(time.time())),
        ).lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Diesen Namen gibt es schon.") from None
    catalog.copy_starter(con, user_id)
    return user_id


def keep_one_admin(con: sqlite3.Connection) -> None:
    """Nach einer Änderung aufrufen: Ohne aktiven Admin wird sie zurückgenommen."""
    if not con.execute("SELECT 1 FROM users WHERE role = 'admin' AND status = 'active'").fetchone():
        raise HTTPException(409, "Mindestens ein aktiver Admin muss bleiben.")


def audit(con: sqlite3.Connection, actor: str, action: str, target: str) -> None:
    con.execute(
        "INSERT INTO audit (at, actor, action, target) VALUES (?, ?, ?, ?)",
        (int(time.time()), actor, action, target),
    )
