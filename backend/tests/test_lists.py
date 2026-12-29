import pytest

from packliste import db

from .conftest import PASSWORD


def template(c, name):
    return next(t for t in c.get("/api/catalog").json()["templates"] if t["name"] == name)


def new_list(c, *names, title="Test"):
    ids = [template(c, n)["id"] for n in names]
    return c.post("/api/lists", json={"title": title, "templateIds": ids}).json()["id"]


def find(packlist, item_id):
    return next(i for i in packlist["items"] if i["id"] == item_id)


def shared_item(c, list_id):
    """Ein Gegenstand, den nur eine Person mitbringen muss."""
    return next(i for i in c.get(f"/api/lists/{list_id}").json()["items"] if not i["perPerson"])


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


def test_edit_items_and_their_templates(eljo, mia):
    def item():
        return next(i for i in eljo.get("/api/catalog").json()["items"] if i["id"] == item_id)

    work, trip = template(eljo, "Arbeit"), template(eljo, "Afrika")
    item_id = next(i for i in work["itemIds"] if i in trip["itemIds"])
    path = f"/api/items/{item_id}"

    assert eljo.put(path, json={"name": "Neu", "category": "Baby"}).status_code == 204
    assert (item()["name"], item()["category"]) == ("Neu", "Baby")
    assert item_id in template(eljo, "Arbeit")["itemIds"]

    body = {"name": "Neu", "category": "Baby", "templateIds": [work["id"], template(eljo, "Alles")["id"]]}
    assert eljo.put(path, json=body).status_code == 204
    assert item_id in template(eljo, "Arbeit")["itemIds"]
    assert item_id not in template(eljo, "Afrika")["itemIds"]

    # Eine fremde Vorlage nimmt die ganze Änderung zurück.
    foreign = {"name": "Anders", "category": "Baby", "templateIds": [template(mia, "Arbeit")["id"]]}
    assert eljo.put(path, json=foreign).status_code == 404
    assert item()["name"] == "Neu" and item_id in template(eljo, "Arbeit")["itemIds"]

    list_id = new_list(eljo, "Arbeit")
    assert eljo.delete(path).status_code == 204
    assert item_id not in template(eljo, "Arbeit")["itemIds"]
    assert eljo.get(f"/api/lists/{list_id}").json()["total"] == 48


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
        ("PUT", f"{base}/who", {"itemIds": [item], "perPerson": True}),
        ("DELETE", f"{base}/members/1", None),
    ]:
        assert mia.request(method, path, json=body).status_code == 404, (method, path)
    # Ein Gegenstand einer fremden Liste ist auch über die eigene Liste nicht erreichbar.
    own = new_list(mia)
    assert mia.put(f"/api/lists/{own}/items/{item}", json={"checked": True}).status_code == 404
    mia.put(f"/api/lists/{own}/who", json={"itemIds": [item], "perPerson": True})
    mia.delete(f"/api/lists/{own}/items/{item}")
    after = eljo.get(base).json()
    assert (after["total"], after["packed"]) == (52, 0)


def test_pack_together(eljo, mia, shared):
    list_id, _ = shared
    item = shared_item(mia, list_id)
    mia.put(f"/api/lists/{list_id}/items/{item['id']}", json={"checked": True})
    seen = eljo.get(f"/api/lists/{list_id}").json()
    assert seen["packed"] == 1 and find(seen, item["id"])["checkedBy"] == ["Mia"]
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
    item = shared_item(mia, list_id)
    mia.put(f"/api/lists/{list_id}/items/{item['id']}", json={"checked": True})
    own = new_list(mia, title="Mias Liste")
    assert mia.post("/api/auth/delete-account", json={"password": PASSWORD}).status_code == 204
    seen = eljo.get(f"/api/lists/{list_id}").json()
    assert seen["packed"] == 1 and find(seen, item["id"])["checkedBy"] == [] and len(seen["members"]) == 1
    assert eljo.get(f"/api/lists/{own}").status_code == 404


def test_everyone_packs_their_own(eljo, mia, shared):
    list_id, _ = shared
    base = f"/api/lists/{list_id}"
    view = lambda c: c.get(base).json()  # noqa: E731
    item = next(i for i in view(eljo)["items"] if i["name"] == "Zahnbürste")
    assert item["perPerson"]

    mia.put(f"{base}/items/{item['id']}", json={"checked": True})
    assert (find(view(mia), item["id"])["checked"], view(mia)["packed"]) == (True, 1)
    assert (find(view(eljo), item["id"])["checked"], view(eljo)["packed"]) == (False, 0)
    assert find(view(eljo), item["id"])["checkedBy"] == ["Mia"]
    assert [(m["name"], m["ownPacked"]) for m in view(eljo)["members"]] == [("Eljo", 0), ("Mia", 1)]
    assert eljo.get("/api/lists").json()[0]["packed"] == 0 and mia.get("/api/lists").json()[0]["packed"] == 1

    eljo.put(f"{base}/items/{item['id']}", json={"checked": True})
    mia.put(f"{base}/items/{item['id']}", json={"checked": False})
    assert find(view(eljo), item["id"])["checkedBy"] == ["Eljo"]
    eljo.post(f"{base}/reset")
    assert view(eljo)["packed"] == 0


def test_marking_keeps_existing_checks(eljo, mia, shared):
    list_id, _ = shared
    base = f"/api/lists/{list_id}"
    item = shared_item(eljo, list_id)["id"]
    mark = lambda value: mia.put(f"{base}/who", json={"itemIds": [item], "perPerson": value})  # noqa: E731
    state = lambda c: find(c.get(base).json(), item)  # noqa: E731

    eljo.put(f"{base}/items/{item}", json={"checked": True})
    assert mark(True).status_code == 204
    assert (state(eljo)["checked"], state(mia)["checked"]) == (True, False)
    assert mark(False).status_code == 204
    assert state(mia)["checked"] and state(mia)["checkedBy"] == ["Eljo"]


def test_own_checks_go_when_a_member_leaves(eljo, mia, shared):
    list_id, token = shared
    base = f"/api/lists/{list_id}"
    data = mia.get(base).json()
    item = next(i for i in data["items"] if i["perPerson"])["id"]
    mia.put(f"{base}/items/{item}", json={"checked": True})
    member = next(m for m in data["members"] if m["name"] == "Mia")["id"]
    assert mia.delete(f"{base}/members/{member}").status_code == 204
    assert find(eljo.get(base).json(), item)["checkedBy"] == []
    mia.post("/api/lists/join", json={"token": token})
    assert mia.get(base).json()["packed"] == 0


def test_choice_in_the_catalog_applies_to_new_lists(eljo):
    zelt = next(i for i in eljo.get("/api/catalog").json()["items"] if i["name"] == "Zelt")
    assert zelt["perPerson"] is False
    eljo.put(f"/api/items/{zelt['id']}", json={"name": "Zelt", "category": "Schlafsachen", "perPerson": True})
    items = eljo.get(f"/api/lists/{new_list(eljo, 'Outdoor')}").json()["items"]
    assert next(i for i in items if i["name"] == "Zelt")["perPerson"] is True


def test_older_databases_are_upgraded(eljo):
    list_id = new_list(eljo, "Indoor")
    with db.write() as con:
        con.execute("DROP TABLE list_checks")
        con.execute("ALTER TABLE items DROP COLUMN per_person")
        con.execute("ALTER TABLE list_items DROP COLUMN per_person")
        con.execute("ALTER TABLE list_items DROP COLUMN person_id")
        for table, column in (("items", "quantity"), ("list_items", "quantity"), ("lists", "days"), *((t, "weather") for t in ("items", "list_items", "lists"))):
            con.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
    db.init()
    db.init()
    items = {i["name"]: i["perPerson"] for i in eljo.get("/api/catalog").json()["items"]}
    assert items["Zahnbürste"] and not items["Zelt"]
    # Laufende Listen verhalten sich weiter wie bisher.
    assert not any(i["perPerson"] for i in eljo.get(f"/api/lists/{list_id}").json()["items"])
    # Mengenregeln kommen dazu, zählen dort aber erst mit eingetragenen Tagen.
    packlist = eljo.get(f"/api/lists/{list_id}").json()
    assert packlist["days"] is None
    assert next(i for i in packlist["items"] if i["name"] == "Unterhosen")["quantity"] == PER_DAY


def test_item_for_one_person(eljo, mia, shared):
    list_id, _ = shared
    base = f"/api/lists/{list_id}"
    data = eljo.get(base).json()
    item = shared_item(eljo, list_id)["id"]
    person = {m["name"]: m["id"] for m in data["members"]}
    own = lambda: {m["name"]: (m["ownPacked"], m["ownTotal"]) for m in eljo.get(base).json()["members"]}  # noqa: E731
    each = own()["Eljo"][1]

    assert eljo.put(f"{base}/who", json={"itemIds": [item], "personId": person["Mia"]}).status_code == 204
    assert find(mia.get(base).json(), item)["personId"] == person["Mia"]
    mia.put(f"{base}/items/{item}", json={"checked": True})
    assert find(eljo.get(base).json(), item)["checked"]
    assert own() == {"Eljo": (0, each), "Mia": (1, each + 1)}

    assert eljo.put(f"{base}/who", json={"itemIds": [item], "personId": 999}).status_code == 409
    new = {"name": "Gitarre", "category": "Anderes", "personId": person["Mia"]}
    assert eljo.post(f"{base}/items", json=new).status_code == 204
    assert own()["Mia"] == (1, each + 2)

    # Wer nicht mehr mitpackt, bringt auch nichts mehr mit.
    eljo.delete(f"{base}/members/{person['Mia']}")
    assert all(i["personId"] is None for i in eljo.get(base).json()["items"])


PER_DAY = {"amount": 1, "perDays": 1, "extra": 1, "max": None}


def test_quantities_and_days(eljo):
    socks = next(i for i in eljo.get("/api/catalog").json()["items"] if i["name"] == "Socken")
    assert socks["quantity"] == PER_DAY
    rule = {"amount": 2, "perDays": 3, "extra": 0, "max": 8}
    body = {"name": "Socken", "category": "Kleider", "perPerson": True, "quantity": rule}
    assert eljo.put(f"/api/items/{socks['id']}", json=body).status_code == 204
    assert eljo.put(f"/api/items/{socks['id']}", json=body | {"quantity": {"amount": 0}}).status_code == 422

    template = eljo.get("/api/catalog").json()["templates"][0]["id"]
    new = {"title": "Italien", "templateIds": [template], "days": 5}
    assert eljo.post("/api/lists", json=new | {"days": 0}).status_code == 422
    base = f"/api/lists/{eljo.post('/api/lists', json=new).json()['id']}"
    packlist = eljo.get(base).json()
    assert packlist["days"] == 5
    assert next(i for i in packlist["items"] if i["name"] == "Socken")["quantity"] == rule
    assert next(i for i in packlist["items"] if i["name"] == "Zelt")["quantity"] is None

    eljo.put(base, json={"title": "Italien", "days": 7})
    eljo.post(f"{base}/items", json={"name": "Hut", "category": "Kleider", "quantity": {"amount": 2}})
    packlist = eljo.get(base).json()
    assert packlist["days"] == 7
    assert packlist["items"][-1]["quantity"] == {"amount": 2, "perDays": None, "extra": 0, "max": None}


def test_weather_hides_what_does_not_fit(eljo):
    template = eljo.get("/api/catalog").json()["templates"][0]["id"]
    new = {"title": "Ski", "templateIds": [template]}
    base = f"/api/lists/{eljo.post('/api/lists', json=new).json()['id']}"
    everything = eljo.get(base).json()
    trunks = next(i for i in everything["items"] if i["name"] == "Badehose")
    eljo.put(f"{base}/items/{trunks['id']}", json={"checked": True})

    assert eljo.put(base, json={"title": "Ski", "weather": "kalt"}).status_code == 422
    eljo.put(base, json={"title": "Ski", "weather": "cold"})
    cold = eljo.get(base).json()
    names = {i["name"] for i in cold["items"]}
    assert "Mütze" in names and "Zelt" in names and "Badehose" not in names
    assert (cold["total"], cold["packed"]) == (len(names), 0)
    assert cold["members"][0]["ownPacked"] == 0
    assert cold["members"][0]["ownTotal"] == sum(i["perPerson"] for i in cold["items"])

    # Beim Zurückschalten ist alles wieder da, auch der Haken.
    eljo.put(base, json={"title": "Ski", "weather": "warm"})
    warm = eljo.get(base).json()
    assert "Mütze" not in {i["name"] for i in warm["items"]}
    assert warm["packed"] == 1


def test_adding_a_hidden_item_shows_it_again(eljo):
    template = eljo.get("/api/catalog").json()["templates"][0]["id"]
    new = {"title": "Therme", "templateIds": [template], "weather": "cold"}
    base = f"/api/lists/{eljo.post('/api/lists', json=new).json()['id']}"
    trunks = {"name": "Badehose", "category": "Kleider", "perPerson": True}
    count = lambda: sum(i["name"] == "Badehose" for i in eljo.get(base).json()["items"])  # noqa: E731
    assert count() == 0
    assert eljo.post(f"{base}/items", json=trunks).status_code == 204
    assert count() == 1
    assert eljo.post(f"{base}/items", json=trunks).status_code == 409
