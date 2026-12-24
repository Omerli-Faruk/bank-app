import re

import pytest
from conftest import assert_error, data, new_email, token_hash

PASSWORD = "Correct-horse"


def register(client, email, name="Alice"):
    return client.post("/register", json={"name": name, "email": email, "password": PASSWORD})


def login(client, email, password=PASSWORD):
    return client.post("/login", json={"email": email, "password": password})


def test_register(anonymous, db):
    email = new_email()
    user = data(register(anonymous, f" {email.upper()} ", " Alice "), 201)
    assert user == {"id": user["id"], "name": "Alice", "email": email, "is_admin": False}

    password_hash = db.value("SELECT password_hash FROM users WHERE id = %s", user["id"])
    assert re.fullmatch(r"\$2[aby]\$12\$.{53}", password_hash)

    assert_error(register(anonymous, email), 409, "email_taken")


@pytest.mark.parametrize(
    "change",
    [
        {"name": "   "},
        {"name": "a" * 101},
        {"email": "alice"},
        {"email": "@example.com"},
        {"password": "1234567"},
        {"password": "correct horse"},
        {"password": " correct-horse"},
        {"password": "ğ" * 37},  # 37 characters, 74 bytes
        {"password": None},
    ],
    ids=["blank name", "long name", "no @", "nothing before @", "short password", "space in password", "space before password", "password over 72 bytes", "no password"],
)
def test_register_with_invalid_input(anonymous, change):
    body = {"name": "Alice", "email": new_email(), "password": PASSWORD}
    assert_error(anonymous.post("/register", json=body | change), 400, "invalid_input")


def test_broken_json(anonymous):
    response = anonymous.post("/register", content="{", headers={"Content-Type": "application/json"})
    assert_error(response, 400, "invalid_input")


def test_login_and_logout(anonymous, db):
    email = new_email()
    user = data(register(anonymous, email), 201)
    assert_error(anonymous.get("/me"), 401, "not_logged_in")

    response = login(anonymous, email.upper())
    assert data(response) == user
    cookie = response.headers["Set-Cookie"]
    token = re.match(r"session=([\w-]{43});", cookie).group(1)
    assert {"httponly", "samesite=lax", "path=/", "max-age=604800"} <= set(cookie.lower().split("; "))
    assert db.value("SELECT user_id FROM sessions WHERE token_hash = %s", token_hash(token)) == user["id"]
    assert data(anonymous.get("/me")) == user

    assert anonymous.post("/logout").status_code == 204
    # The old cookie must be useless even if someone kept a copy of it.
    anonymous.cookies.set("session", token)
    assert_error(anonymous.get("/me"), 401, "not_logged_in")


def test_wrong_password_and_unknown_email_get_the_same_answer(anonymous):
    email = new_email()
    data(register(anonymous, email), 201)
    wrong_password = login(anonymous, email, "wrong password")
    unknown_email = login(anonymous, new_email())
    assert_error(wrong_password, 401, "invalid_credentials")
    assert_error(unknown_email, 401, "invalid_credentials")
    assert wrong_password.json() == unknown_email.json()


def test_five_wrong_passwords_lock_the_email(anonymous, db):
    email = new_email()
    data(register(anonymous, email), 201)
    for _ in range(5):
        assert_error(login(anonymous, email, "wrong password"), 401, "invalid_credentials")
    assert_error(login(anonymous, email), 429, "too_many_attempts")

    minutes = db.value("SELECT extract(epoch FROM locked_until - now()) / 60 FROM login_attempts WHERE email = %s", email)
    assert 14 < minutes <= 15
    db.run("UPDATE login_attempts SET locked_until = now() - interval '1 second' WHERE email = %s", email)
    data(login(anonymous, email))


def test_password_is_case_sensitive(anonymous):
    email = new_email()
    data(register(anonymous, email), 201)
    assert_error(login(anonymous, email, PASSWORD.lower()), 401, "invalid_credentials")
    data(login(anonymous, email))


def test_login_resets_the_count_of_wrong_passwords(anonymous):
    email = new_email()
    data(register(anonymous, email), 201)
    for _ in range(2):
        for _ in range(3):
            assert_error(login(anonymous, email, "wrong password"), 401, "invalid_credentials")
        data(login(anonymous, email))


def test_expired_session(alice, db):
    assert data(alice.http.get("/me"))["id"] == alice.id
    db.run("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = %s", alice.id)
    assert_error(alice.http.get("/me"), 401, "not_logged_in")


@pytest.mark.parametrize(
    "request_line",
    [
        "GET /accounts",
        "POST /accounts",
        "POST /accounts/1/deposit",
        "POST /accounts/1/withdraw",
        "POST /transfers",
        "GET /accounts/1/entries",
        "GET /admin/accounts",
    ],
)
def test_addresses_that_need_a_session(anonymous, request_line):
    method, path = request_line.split()
    assert_error(anonymous.request(method, path), 401, "not_logged_in")


@pytest.mark.parametrize("header", [{"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://other.example"}], ids=str)
def test_request_sent_by_another_site(alice, header):
    assert_error(alice.http.post("/accounts", headers=header), 403, "cross_origin")
    assert data(alice.http.get("/accounts", headers=header)) == []


def test_request_sent_by_the_same_site(alice, base_url):
    data(alice.http.post("/accounts", headers={"Sec-Fetch-Site": "same-origin", "Origin": base_url}), 201)
