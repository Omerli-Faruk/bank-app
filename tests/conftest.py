import base64
import hashlib
import os
import secrets
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

import httpx
import psycopg
import pytest

URLS = {"go": "http://127.0.0.1:8080", "py": "http://127.0.0.1:5000"}


def pytest_addoption(parser):
    parser.addoption("--backend", choices=["go", "py", "both"], default="go", help="which backend to test (default: go)")


def chosen(config) -> list[str]:
    option = config.getoption("--backend")
    return ["go", "py"] if option == "both" else [option]


def pytest_sessionstart(session):
    for backend in chosen(session.config):
        try:
            httpx.get(URLS[backend], timeout=3)
        except httpx.TransportError:
            pytest.exit(f"No answer from the {backend} backend at {URLS[backend]}. Start it first.", 2)


def pytest_generate_tests(metafunc):
    if "backend" in metafunc.fixturenames:
        metafunc.parametrize("backend", chosen(metafunc.config))


def database_url() -> str:
    if url := os.environ.get("DATABASE_URL"):
        return url
    for line in (Path(__file__).parent.parent / ".env").read_text(encoding="utf-8").splitlines():
        if line.startswith("DATABASE_URL="):
            return line.removeprefix("DATABASE_URL=").strip()
    raise RuntimeError("DATABASE_URL is not set")


class Database:
    def __init__(self, connection: psycopg.Connection):
        self.connection = connection

    def run(self, sql: str, *values) -> None:
        self.connection.execute(sql, values)

    def value(self, sql: str, *values):
        row = self.connection.execute(sql, values).fetchone()
        return row[0] if row else None

    def check_balance(self, account_id: int, expected: str) -> None:
        """The stored balance and the sum of the ledger entries must both be right."""
        balance = self.value("SELECT balance FROM accounts WHERE id = %s", account_id)
        entries = self.value("SELECT coalesce(sum(amount), 0) FROM entries WHERE account_id = %s", account_id)
        assert (balance, entries) == (Decimal(expected), Decimal(expected))


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_email() -> str:
    return f"test-{secrets.token_hex(8)}@example.com"


def new_key() -> dict[str, str]:
    return {"Idempotency-Key": secrets.token_hex(16)}


def data(response: httpx.Response, status: int = 200):
    """Checks a successful response and returns what is inside "data"."""
    assert response.status_code == status, response.text
    body = response.json()
    assert list(body) == ["data"]
    return body["data"]


def assert_error(response: httpx.Response, status: int, code: str) -> None:
    assert response.status_code == status, response.text
    body = response.json()
    assert list(body) == ["error"]
    assert body["error"]["code"] == code
    assert body["error"]["message"]


@dataclass
class Customer:
    """A logged-in user. `http` sends the session cookie with every request."""

    id: int
    email: str
    token: str
    http: httpx.Client

    def open_account(self, balance: str | None = None) -> int:
        account_id = data(self.http.post("/accounts"), 201)["id"]
        if balance is not None:
            data(self.deposit(account_id, balance), 201)
        return account_id

    def deposit(self, account_id: int, amount, key=None) -> httpx.Response:
        return self.http.post(f"/accounts/{account_id}/deposit", json={"amount": amount}, headers=key or new_key())

    def withdraw(self, account_id: int, amount, key=None) -> httpx.Response:
        return self.http.post(f"/accounts/{account_id}/withdraw", json={"amount": amount}, headers=key or new_key())

    def transfer(self, source: int, target: int, amount, key=None) -> httpx.Response:
        body = {"from_account_id": source, "to_account_id": target, "amount": amount}
        return self.http.post("/transfers", json=body, headers=key or new_key())


@pytest.fixture(scope="session")
def db():
    with psycopg.connect(database_url(), autocommit=True) as connection:
        yield Database(connection)


@pytest.fixture
def cash_id(db) -> int:
    return db.value("SELECT id FROM accounts WHERE kind = 'cash'")


@pytest.fixture
def base_url(backend) -> str:
    return URLS[backend]


@pytest.fixture
def anonymous(base_url):
    """A client without a session."""
    with httpx.Client(base_url=base_url, timeout=10) as client:
        yield client


@pytest.fixture
def new_customer(base_url, db):
    """Creates users and sessions straight in the database, as the other backend would.

    Only test_2_users.py depends on register and login.
    """
    clients = []

    def create(name: str, is_admin: bool = False) -> Customer:
        email = new_email()
        user_id = db.value(
            "INSERT INTO users (name, email, password_hash, is_admin) VALUES (%s, %s, 'unused', %s) RETURNING id",
            name,
            email,
            is_admin,
        )
        token = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()
        db.run(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (%s, %s, now() + interval '1 hour')",
            token_hash(token),
            user_id,
        )
        client = httpx.Client(base_url=base_url, timeout=10, headers={"Cookie": f"session={token}"})
        clients.append(client)
        return Customer(user_id, email, token, client)

    yield create
    for client in clients:
        client.close()


@pytest.fixture
def alice(new_customer) -> Customer:
    return new_customer("Alice")


@pytest.fixture
def bob(new_customer) -> Customer:
    return new_customer("Bob")
