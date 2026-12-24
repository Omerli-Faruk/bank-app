import pytest
from conftest import assert_error, data, new_key


def test_deposit_withdraw_and_transfer(alice, bob, db, cash_id):
    account, other = alice.open_account(), bob.open_account()
    deposit = data(alice.deposit(account, "500"), 201)
    withdrawal = data(alice.withdraw(account, "120.5"), 201)
    transfer = data(alice.transfer(account, other, "100.25"), 201)

    def expected(transaction, kind, source, target, amount):
        return {
            "id": transaction["id"],
            "kind": kind,
            "from_account_id": source,
            "to_account_id": target,
            "amount": amount,
            "created_at": transaction["created_at"],
        }

    assert deposit == expected(deposit, "deposit", cash_id, account, "500.00")
    assert withdrawal == expected(withdrawal, "withdrawal", account, cash_id, "120.50")
    assert transfer == expected(transfer, "transfer", account, other, "100.25")
    assert data(alice.http.get("/accounts"))[0]["balance"] == "279.25"
    db.check_balance(account, "279.25")
    db.check_balance(other, "100.25")


def test_amounts_are_exact(alice, db):
    account = alice.open_account("1000000.00")
    for _ in range(3):
        data(alice.deposit(account, "0.10"), 201)
    db.check_balance(account, "1000000.30")


@pytest.mark.parametrize("amount", ["0", "-5", "+5", "1.234", "1e3", "1,50", "", "NaN", "1000000.01", 5, None], ids=repr)
def test_invalid_amounts(alice, db, amount):
    source, target = alice.open_account("50"), alice.open_account()
    assert_error(alice.deposit(source, amount), 400, "invalid_input")
    assert_error(alice.withdraw(source, amount), 400, "invalid_input")
    assert_error(alice.transfer(source, target, amount), 400, "invalid_input")
    db.check_balance(source, "50")


def test_more_than_the_balance(alice, bob, db):
    source, target = alice.open_account("50"), bob.open_account()
    assert_error(alice.withdraw(source, "50.01"), 422, "insufficient_funds")
    assert_error(alice.transfer(source, target, "50.01"), 422, "insufficient_funds")
    db.check_balance(source, "50")
    db.check_balance(target, "0")
    data(alice.withdraw(source, "50"), 201)
    db.check_balance(source, "0")


def test_account_of_someone_else(alice, bob, db):
    account, own = alice.open_account("50"), bob.open_account("50")
    assert_error(bob.deposit(account, "10"), 404, "not_found")
    assert_error(bob.withdraw(account, "10"), 404, "not_found")
    assert_error(bob.transfer(account, own, "10"), 404, "not_found")
    assert_error(bob.http.get(f"/accounts/{account}/entries"), 404, "not_found")
    db.check_balance(account, "50")


def test_receivers_that_cannot_be_paid(alice, db, cash_id):
    account = alice.open_account("50")
    assert_error(alice.transfer(account, 999_999_999_999, "10"), 404, "not_found")
    assert_error(alice.transfer(account, cash_id, "10"), 404, "not_found")
    assert_error(alice.transfer(account, account, "10"), 422, "same_account")
    db.check_balance(account, "50")


def test_retry_with_the_same_key_moves_money_once(alice, bob, db):
    account, other = alice.open_account("100"), bob.open_account()
    key = new_key()
    first = data(alice.transfer(account, other, "100", key), 201)
    # The account is empty now. A retry still gets the first answer, not insufficient_funds.
    assert data(alice.transfer(account, other, "100.00", key), 200) == first
    db.check_balance(account, "0")
    db.check_balance(other, "100")

    for pay in (alice.deposit, alice.withdraw):
        key = new_key()
        assert data(pay(account, "10", key), 201) == data(pay(account, "10", key), 200)
    db.check_balance(account, "0")


def test_same_key_for_a_different_payment(alice, db):
    account, other = alice.open_account("500"), alice.open_account()
    key = new_key()
    data(alice.deposit(account, "10", key), 201)
    assert_error(alice.deposit(account, "11", key), 409, "idempotency_key_reused")
    assert_error(alice.deposit(other, "10", key), 409, "idempotency_key_reused")
    assert_error(alice.withdraw(account, "10", key), 409, "idempotency_key_reused")
    db.check_balance(account, "510")


def test_keys_of_two_users_do_not_collide(alice, bob):
    key = new_key()
    data(alice.deposit(alice.open_account(), "10", key), 201)
    data(bob.deposit(bob.open_account(), "10", key), 201)


@pytest.mark.parametrize("key", [None, "k" * 101], ids=["missing", "too long"])
def test_invalid_idempotency_key(alice, db, key):
    account, other = alice.open_account("50"), alice.open_account()
    headers = {} if key is None else {"Idempotency-Key": key}
    transfer = {"from_account_id": account, "to_account_id": other, "amount": "10"}
    for path, body in [
        (f"/accounts/{account}/deposit", {"amount": "10"}),
        (f"/accounts/{account}/withdraw", {"amount": "10"}),
        ("/transfers", transfer),
    ]:
        assert_error(alice.http.post(path, json=body, headers=headers), 400, "invalid_input")
    db.check_balance(account, "50")
