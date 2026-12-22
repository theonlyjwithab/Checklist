import time

import pytest

from packliste import auth, cli, db
from packliste.app import app

from .conftest import PASSWORD

PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/signup", "/api/auth/reset"}
ENDPOINTS = [(method.upper(), path) for path, methods in app.openapi()["paths"].items() for method in methods]


def login(client, name="Eljo", password=PASSWORD):
    return client.post("/api/auth/login", json={"name": name, "password": password})


def user_id(admin, name):
    return next(a["id"] for a in admin.get("/api/admin/accounts").json() if a["name"] == name)


def fill(path):
    for name in ("list_id", "item_id", "user_id", "template_id", "invite_id"):
        path = path.replace(f"{{{name}}}", "999")
    return path


def test_there_are_endpoints_to_check():
    assert len(ENDPOINTS) > 30


@pytest.mark.parametrize("method,path", ENDPOINTS)
def test_every_endpoint_needs_a_session(client, method, path):
    status = client().request(method, fill(path)).status_code
    assert (status != 401) if path in PUBLIC else (status == 401)


@pytest.mark.parametrize("method,path", [e for e in ENDPOINTS if "/admin/" in e[1]])
def test_admin_endpoints_reject_users(mia, method, path):
    assert mia.request(method, fill(path), json={}).status_code == 403


def test_writes_need_the_csrf_header(eljo):
    assert eljo.post("/api/lists", json={"title": "x"}, headers={auth.CSRF_HEADER: "fremd"}).status_code == 403


def test_cookie_is_protected_and_only_hashes_are_stored(eljo):
    cookie = login(eljo).headers["set-cookie"].lower()
    assert all(flag in cookie for flag in ("httponly", "secure", "samesite=strict"))
    with db.read() as con:
        assert eljo.cookies[auth.COOKIE] not in str([tuple(r) for r in con.execute("SELECT * FROM sessions")])
        assert con.execute("SELECT password_hash FROM users").fetchone()[0].startswith("$argon2id$")


def test_login_ignores_case_and_hides_which_names_exist(client, eljo):
    c = client()
    assert login(c, "eLJO").status_code == 204
    wrong_password, wrong_name = login(c, password="falsch"), login(c, "Niemand")
    assert (wrong_password.status_code, wrong_password.json()) == (wrong_name.status_code, wrong_name.json())


def test_failures_lock_the_device_not_the_account(client, eljo, monkeypatch):
    attacker = client()
    for _ in range(5):
        assert login(attacker, password="falsch").status_code == 400
    assert login(attacker).status_code == 429
    assert login(client()).status_code == 204
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + auth.LOCK_SECONDS + 1)
    assert login(attacker).status_code == 204


def test_invites_work_once_and_expire(client, eljo, monkeypatch):
    def signup(code, name, password=PASSWORD):
        return client().post("/api/auth/signup", json={"code": code, "name": name, "password": password})

    invite = lambda: eljo.post("/api/admin/invites", json={"note": "Test"}).json()["code"]  # noqa: E731
    code = invite()
    assert signup("geraten", "Mia").status_code == 400
    assert signup(code, "Mia", "zu kurz").status_code == 422
    assert signup(code, "ELJO").status_code == 409
    assert signup(code, "Mia").status_code == 204
    assert signup(code, "Tom").status_code == 400

    withdrawn = invite()
    eljo.delete(f"/api/admin/invites/{eljo.get('/api/admin/invites').json()[0]['id']}")
    assert signup(withdrawn, "Tom").status_code == 400

    expired, now = invite(), time.time()
    monkeypatch.setattr(time, "time", lambda: now + 8 * 24 * 3600)
    assert signup(expired, "Tom").status_code == 400


def test_validation_errors_do_not_echo_the_password(client):
    response = client().post("/api/auth/signup", json={"code": "x", "name": "Mia", "password": "geheim"})
    assert response.status_code == 422 and "geheim" not in response.text


def test_change_password_ends_other_sessions(client, eljo):
    other = client()
    login(other)
    assert len(eljo.get("/api/auth/sessions").json()) == 2
    new = "ein anderes Passwort"
    assert eljo.post("/api/auth/password", json={"old": "falsch", "new": new}).status_code == 400
    assert eljo.post("/api/auth/password", json={"old": PASSWORD, "new": new}).status_code == 204
    assert other.get("/api/auth/me").status_code == 401
    assert eljo.get("/api/auth/me").status_code == 200
    assert login(other).status_code == 400
    assert login(other, password=new).status_code == 204


def test_logout_ends_the_session_on_the_server(client, eljo):
    token = eljo.cookies[auth.COOKIE]
    eljo.post("/api/auth/logout")
    assert client().get("/api/auth/me", headers={"cookie": f"{auth.COOKIE}={token}"}).status_code == 401


def test_reset_link_sets_a_new_password_once(client, eljo, mia):
    code = eljo.post(f"/api/admin/accounts/{user_id(eljo, 'Mia')}/reset").json()["code"]
    c, body = client(), {"code": code, "password": "Mias neues Passwort"}
    assert c.post("/api/auth/reset", json=body).status_code == 204
    assert c.get("/api/auth/me").json()["name"] == "Mia"
    assert mia.get("/api/auth/me").status_code == 401
    assert c.post("/api/auth/reset", json=body).status_code == 400


def test_disabling_takes_effect_immediately(eljo, mia):
    path = f"/api/admin/accounts/{user_id(eljo, 'Mia')}"
    assert eljo.patch(path, json={"status": "disabled"}).status_code == 204
    assert mia.get("/api/auth/me").status_code == 401
    assert login(mia, "Mia").status_code == 403
    eljo.patch(path, json={"status": "active"})
    assert mia.get("/api/auth/me").status_code == 401
    assert login(mia, "Mia").status_code == 204
    assert [a["action"] for a in eljo.get("/api/admin/audit").json()][:2] == ["Entsperrt", "Gesperrt"]


def test_one_active_admin_always_remains(eljo, mia):
    assert eljo.patch(f"/api/admin/accounts/{user_id(eljo, 'Eljo')}", json={"role": "user"}).status_code == 409
    assert eljo.post("/api/auth/delete-account", json={"password": PASSWORD}).status_code == 409
    assert eljo.get("/api/auth/me").status_code == 200
    eljo.patch(f"/api/admin/accounts/{user_id(eljo, 'Mia')}", json={"role": "admin"})
    assert eljo.post("/api/auth/delete-account", json={"password": PASSWORD}).status_code == 204
    assert mia.get("/api/admin/accounts").status_code == 200


def test_cli_sets_password_and_signs_out(client, eljo):
    cli.set_password("eljo", "vom Server gesetzt")
    assert eljo.get("/api/auth/me").status_code == 401
    assert login(client(), password="vom Server gesetzt").status_code == 204
    assert cli.create_user("Tom", PASSWORD) == "user"
