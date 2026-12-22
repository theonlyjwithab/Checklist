"""Kommandozeile auf dem Server: python -m packliste.cli create-user NAME | set-password NAME"""

import argparse
import getpass
import sys

from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError

from . import auth, db


def ask_password() -> str:
    password = getpass.getpass("Passwort (mindestens 12 Zeichen): ")
    if password != getpass.getpass("Passwort wiederholen: "):
        sys.exit("Die Passwörter sind verschieden.")
    try:
        return TypeAdapter(auth.NewPassword).validate_python(password)
    except ValidationError:
        sys.exit("Das Passwort braucht 12 bis 200 Zeichen.")


def create_user(name: str, password: str) -> str:
    """Das allererste Konto wird Admin."""
    name = TypeAdapter(auth.UserName).validate_python(name)
    password_hash = auth.hash_password(password)
    with db.write() as con:
        role = "user" if con.execute("SELECT 1 FROM users").fetchone() else "admin"
        auth.create_user(con, name, password_hash, role)
        auth.audit(con, "Kommandozeile", "Konto angelegt", name)
    return role


def set_password(name: str, password: str) -> None:
    password_hash = auth.hash_password(password)
    with db.write() as con:
        user = con.execute("SELECT * FROM users WHERE name_key = ?", (db.name_key(name),)).fetchone()
        if not user:
            sys.exit("Dieses Konto gibt es nicht.")
        con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user["id"]))
        con.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        con.execute("DELETE FROM links WHERE user_id = ?", (user["id"],))
        auth.audit(con, "Kommandozeile", "Passwort neu gesetzt", user["name"])


def main() -> None:
    parser = argparse.ArgumentParser(prog="packliste")
    parser.add_argument("command", choices=["create-user", "set-password"])
    parser.add_argument("name")
    args = parser.parse_args()
    db.init()
    password = ask_password()
    try:
        if args.command == "create-user":
            role = create_user(args.name, password)
            print(f"Konto „{args.name}“ angelegt ({'Admin' if role == 'admin' else 'Benutzer'}).")
        else:
            set_password(args.name, password)
            print("Passwort gesetzt, alle Geräte sind abgemeldet.")
    except HTTPException as e:
        sys.exit(e.detail)
    except ValidationError:
        sys.exit("Der Name braucht 2 bis 30 Zeichen.")


if __name__ == "__main__":
    main()
