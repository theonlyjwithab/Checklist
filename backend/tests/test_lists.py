import pytest

from .conftest import PASSWORD


def template(c, name):
    return next(t for t in c.get("/api/catalog").json()["templates"] if t["name"] == name)


def new_list(c, *names, title="Test"):
    ids = [template(c, n)["id"] for n in names]
    return c.post("/api/lists", json={"title": title, "templateIds": ids}).json()["id"]


@pytest.fixture
def shared(eljo, mia):
    list_id = new_list(eljo, "Indoor")
    token = eljo.get(f"/api/lists/{list_id}/share").json()["token"]
    assert mia.post("/api/lists/join", json={"token": token}).json()["id"] == list_id
    return list_id, token


def test_new_accounts_start_with_the_sheet_plus_two_templates(eljo):
    c = eljo.get("/api/catalog").json()
    assert len(c["items"]) == 137
    assert {t["name"]: len(t["itemIds"]) for t in c["templates"]} == {
        "Alles": 0, "Arbeit": 48, "AirBnB": 56, "Outdoor": 70, "Outdoor AirBnB": 63, "Beach AirBnB": 20,
        "Afrika": 66, "Indoor": 52, "Turnier": 52, "Fahrradausflug": 29,
    }  # fmt: skip


def test_catalogs_are_separate(eljo, mia):
    t = template(eljo, "Arbeit")
    item = t["itemIds"][0]
    assert mia.delete(f"/api/templates/{t['id']}").status_code == 404
    assert mia.put(f"/api/templates/{t['id']}", json={"name": "x"}).status_code == 404
    assert mia.put(f"/api/items/{item}", json={"name": "x", "category": "Bad"}).status_code == 404
    assert mia.delete(f"/api/items/{item}").status_code == 404
    assert mia.post("/api/lists", json={"title": "x", "templateIds": [t["id"]]}).status_code == 404
    assert mia.post("/api/templates", json={"name": "x", "baseId": t["id"]}).status_code == 404
    # Auch kein fremder Gegenstand in der eigenen Vorlage.
    assert mia.put(f"/api/templates/{template(mia, 'Arbeit')['id']}/items/{item}").status_code == 404
    assert eljo.delete(f"/api/templates/{t['id']}").status_code == 204
    assert template(mia, "Arbeit")


def test_edit_templates(eljo):
    base = template(eljo, "AirBnB")
    new_id = eljo.post("/api/templates", json={"name": "Skiurlaub", "baseId": base["id"]}).json()["id"]
    body = {"name": "Skibrille", "category": "Sport", "templateIds": [new_id]}
    assert eljo.post("/api/items", json=body).status_code == 204
    assert eljo.post("/api/items", json=body | {"name": " SKIBRILLE "}).status_code == 409
    ski = template(eljo, "Skiurlaub")
    assert len(ski["itemIds"]) == 57 and len(template(eljo, "AirBnB")["itemIds"]) == 56
    assert eljo.delete(f"/api/templates/{new_id}/items/{ski['itemIds'][0]}").status_code == 204
    assert len(template(eljo, "Skiurlaub")["itemIds"]) == 56
    assert eljo.post("/api/items", json={"name": "   ", "category": "Bad"}).status_code == 422


def test_list_combines_templates_without_duplicates(eljo):
    items = eljo.get(f"/api/lists/{new_list(eljo, 'Turnier', 'Fahrradausflug')}").json()["items"]
    names = [i["name"] for i in items]
    assert len(names) == len(set(names)) and {"Scheiben", "Flickzeug"} <= set(names)
    assert eljo.get(f"/api/lists/{new_list(eljo, 'Alles', 'Turnier')}").json()["total"] == 137
    assert eljo.get(f"/api/lists/{new_list(eljo)}").json()["total"] == 0


def test_started_lists_do_not_follow_the_template(eljo):
    list_id = new_list(eljo, "Indoor")
    eljo.delete(f"/api/templates/{template(eljo, 'Indoor')['id']}")
    assert eljo.get(f"/api/lists/{list_id}").json()["total"] == 52


def test_foreign_lists_look_missing(eljo, mia):
    list_id = new_list(eljo, "Indoor")
    item = eljo.get(f"/api/lists/{list_id}").json()["items"][0]["id"]
    base = f"/api/lists/{list_id}"
    for method, path, body in [
        ("GET", base, None),
        ("PUT", base, {"title": "x"}),
        ("DELETE", base, None),
        ("GET", f"{base}/share", None),
        ("POST", f"{base}/reset", None),
        ("POST", f"{base}/items", {"name": "x", "category": "Bad"}),
        ("PUT", f"{base}/items/{item}", {"checked": True}),
        ("DELETE", f"{base}/items/{item}", None),
        ("DELETE", f"{base}/members/1", None),
    ]:
        assert mia.request(method, path, json=body).status_code == 404, (method, path)
    # Ein Gegenstand einer fremden Liste ist auch über die eigene Liste nicht erreichbar.
    own = new_list(mia)
    mia.put(f"/api/lists/{own}/items/{item}", json={"checked": True})
    mia.delete(f"/api/lists/{own}/items/{item}")
    after = eljo.get(base).json()
    assert (after["total"], after["packed"]) == (52, 0)


def test_pack_together(eljo, mia, shared):
    list_id, _ = shared
    item = mia.get(f"/api/lists/{list_id}").json()["items"][0]
    mia.put(f"/api/lists/{list_id}/items/{item['id']}", json={"checked": True})
    seen = eljo.get(f"/api/lists/{list_id}").json()
    assert seen["packed"] == 1 and seen["items"][0]["checkedBy"] == "Mia"
    assert [m["name"] for m in seen["members"]] == ["Eljo", "Mia"]
    eljo.post(f"/api/lists/{list_id}/reset")
    assert mia.get(f"/api/lists/{list_id}").json()["packed"] == 0


def test_removed_members_stay_out(eljo, mia, shared):
    list_id, token = shared
    assert mia.delete(f"/api/lists/{list_id}").status_code == 403
    member = eljo.get(f"/api/lists/{list_id}").json()["members"][1]["id"]
    assert eljo.delete(f"/api/lists/{list_id}/members/{member}").status_code == 204
    assert mia.get(f"/api/lists/{list_id}").status_code == 404
    assert mia.post("/api/lists/join", json={"token": token}).status_code == 404


def test_checks_survive_when_a_member_deletes_the_account(eljo, mia, shared):
    list_id, _ = shared
    item = mia.get(f"/api/lists/{list_id}").json()["items"][0]
    mia.put(f"/api/lists/{list_id}/items/{item['id']}", json={"checked": True})
    own = new_list(mia, title="Mias Liste")
    assert mia.post("/api/auth/delete-account", json={"password": PASSWORD}).status_code == 204
    seen = eljo.get(f"/api/lists/{list_id}").json()
    assert seen["packed"] == 1 and seen["items"][0]["checkedBy"] is None and len(seen["members"]) == 1
    assert eljo.get(f"/api/lists/{own}").status_code == 404
