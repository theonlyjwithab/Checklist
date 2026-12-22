import pytest
from fastapi.testclient import TestClient

from packliste import auth, cli, db
from packliste.app import app

PASSWORD = "ein langes Passwort"


@pytest.fixture(autouse=True)
def database(tmp_path, monkeypatch):
    monkeypatch.setenv("PACKLISTE_DB", str(tmp_path / "test.db"))
    db.init()


@pytest.fixture
def client():
    """Neues, nicht angemeldetes Gerät mit eigener IP-Adresse."""
    count = 0

    def make() -> TestClient:
        nonlocal count
        count += 1
        return TestClient(
            app,
            base_url="https://test",
            headers={auth.CSRF_HEADER: auth.CSRF_VALUE},
            client=(f"10.0.0.{count}", 1),
        )

    return make


@pytest.fixture
def eljo(client):
    assert cli.create_user("Eljo", PASSWORD) == "admin"
    c = client()
    assert c.post("/api/auth/login", json={"name": "Eljo", "password": PASSWORD}).status_code == 204
    return c


@pytest.fixture
def mia(client, eljo):
    code = eljo.post("/api/admin/invites", json={"note": "Mia"}).json()["code"]
    c = client()
    assert c.post("/api/auth/signup", json={"code": code, "name": "Mia", "password": PASSWORD}).status_code == 204
    return c
