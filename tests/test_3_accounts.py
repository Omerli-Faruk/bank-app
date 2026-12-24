import re

from conftest import data


def test_open_and_list_accounts(alice, bob):
    assert data(alice.http.get("/accounts")) == []
    first = data(alice.http.post("/accounts"), 201)
    second = data(alice.http.post("/accounts"), 201)
    assert first == {"id": first["id"], "balance": "0.00", "created_at": first["created_at"]}
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", first["created_at"])
    assert data(alice.http.get("/accounts")) == [first, second]
    assert data(bob.http.get("/accounts")) == []
