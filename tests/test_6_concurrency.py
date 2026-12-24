"""Many payments at the same moment. With --backend both, half of them go to each backend."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import cycle

import httpx
import pytest
from conftest import URLS, chosen, new_key

WORKERS = 20


@pytest.fixture
def base_url(request) -> str:
    return URLS[chosen(request.config)[0]]


@pytest.fixture
def pay_all(request):
    """Sends the payments, 20 at a time, and counts the status codes."""
    clients = [httpx.Client(base_url=URLS[name], timeout=30) for name in chosen(request.config)]

    def send(payments) -> Counter:
        def pay(job):
            client, (customer, path, body, key) = job
            headers = {"Cookie": f"session={customer.token}"} | (key or new_key())
            return client.post(path, json=body, headers=headers).status_code

        with ThreadPoolExecutor(WORKERS) as pool:
            return Counter(pool.map(pay, zip(cycle(clients), payments)))

    yield send
    for client in clients:
        client.close()


def transfer(customer, source, target, amount, key=None):
    return customer, "/transfers", {"from_account_id": source, "to_account_id": target, "amount": amount}, key


def test_no_transfer_is_lost(alice, bob, db, pay_all):
    source, target = alice.open_account("1000"), bob.open_account()
    assert pay_all([transfer(alice, source, target, "1")] * 300) == {201: 300}
    db.check_balance(source, "700")
    db.check_balance(target, "300")


def test_money_cannot_be_spent_twice(alice, bob, db, pay_all):
    source, target = alice.open_account("100"), bob.open_account()
    assert pay_all([transfer(alice, source, target, "10")] * 40) == {201: 10, 422: 30}
    db.check_balance(source, "0")
    db.check_balance(target, "100")


def test_transfers_in_both_directions_do_not_deadlock(alice, bob, db, pay_all):
    first, second = alice.open_account("1000"), bob.open_account("1000")
    there, back = transfer(alice, first, second, "3"), transfer(bob, second, first, "2")
    assert pay_all([there, back] * 100) == {201: 200}
    db.check_balance(first, "900")
    db.check_balance(second, "1100")


def test_deposits_and_withdrawals(alice, db, cash_id, pay_all):
    account = alice.open_account("1000")
    cash_before = db.value("SELECT balance FROM accounts WHERE id = %s", cash_id)
    deposit = (alice, f"/accounts/{account}/deposit", {"amount": "5"}, None)
    withdrawal = (alice, f"/accounts/{account}/withdraw", {"amount": "2"}, None)
    assert pay_all([deposit, withdrawal] * 50) == {201: 100}
    db.check_balance(account, "1150")
    assert db.value("SELECT balance FROM accounts WHERE id = %s", cash_id) == cash_before - 150


def test_same_key_at_the_same_moment(alice, bob, db, pay_all):
    source, target = alice.open_account("100"), bob.open_account()
    assert pay_all([transfer(alice, source, target, "10", new_key())] * 20) == {201: 1, 200: 19}
    db.check_balance(source, "90")
    db.check_balance(target, "10")
