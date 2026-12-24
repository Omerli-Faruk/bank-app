import pytest
from conftest import assert_error, data


def read_pages(customer, path, field, limit):
    rows, sizes, query = [], [], f"limit={limit}"
    while query:
        page = data(customer.http.get(f"{path}?{query}"))
        rows += page[field]
        sizes.append(len(page[field]))
        query = f"limit={limit}&before={page['next_before']}" if page["next_before"] is not None else None
    return rows, sizes


def test_history(alice, bob, cash_id):
    account, other = alice.open_account(), bob.open_account()
    assert data(alice.http.get(f"/accounts/{account}/entries")) == {"entries": [], "next_before": None}
    deposit = data(alice.deposit(account, "100"), 201)
    withdrawal = data(alice.withdraw(account, "30"), 201)
    transfer = data(alice.transfer(account, other, "20"), 201)

    def without_id(customer, account_id):
        entries = data(customer.http.get(f"/accounts/{account_id}/entries"))["entries"]
        return [{field: value for field, value in entry.items() if field != "id"} for entry in entries]

    def expected(transaction, other_account_id, amount):
        return {
            "transaction_id": transaction["id"],
            "kind": transaction["kind"],
            "other_account_id": other_account_id,
            "amount": amount,
            "created_at": transaction["created_at"],
        }

    assert without_id(alice, account) == [
        expected(transfer, other, "-20.00"),
        expected(withdrawal, cash_id, "-30.00"),
        expected(deposit, cash_id, "100.00"),
    ]
    assert without_id(bob, other) == [expected(transfer, account, "20.00")]


def test_history_pages(alice):
    account = alice.open_account()
    for amount in ("1", "2", "3", "4"):
        data(alice.deposit(account, amount), 201)
    entries, sizes = read_pages(alice, f"/accounts/{account}/entries", "entries", 3)
    assert [e["amount"] for e in entries] == ["4.00", "3.00", "2.00", "1.00"]
    assert sizes == [3, 1]
    # A full last page must not promise another one.
    assert read_pages(alice, f"/accounts/{account}/entries", "entries", 2)[1] == [2, 2]


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "limit=abc", "before=abc"])
def test_invalid_paging(alice, new_customer, query):
    assert_error(alice.http.get(f"/accounts/{alice.open_account()}/entries?{query}"), 400, "invalid_input")
    assert_error(new_customer("Admin", is_admin=True).http.get(f"/admin/accounts?{query}"), 400, "invalid_input")


def test_admin_page(alice, new_customer, db, cash_id):
    assert_error(alice.http.get("/admin/accounts"), 403, "forbidden")

    account = alice.open_account("75")
    admin = new_customer("Admin", is_admin=True)
    page = data(admin.http.get("/admin/accounts"))
    assert page["ledger_ok"] is True, "If an earlier run broke the ledger, reset the database (see README.md)."

    accounts, _ = read_pages(admin, "/admin/accounts", "accounts", 100)
    ids = [a["id"] for a in accounts]
    assert ids == sorted(set(ids), reverse=True)
    assert len(ids) == db.value("SELECT count(*) FROM accounts")
    rows = {a["id"]: a for a in accounts}
    assert rows[account] == {
        "id": account,
        "kind": "customer",
        "owner": "Alice",
        "balance": "75.00",
        "entries_total": "75.00",
    }
    assert (rows[cash_id]["kind"], rows[cash_id]["owner"]) == ("cash", None)


def test_admin_page_reports_a_broken_ledger(alice, new_customer, db):
    account = alice.open_account("75")
    admin = new_customer("Admin", is_admin=True)
    db.run("UPDATE accounts SET balance = balance + 1 WHERE id = %s", account)
    try:
        page = data(admin.http.get("/admin/accounts"))
    finally:
        db.run("UPDATE accounts SET balance = balance - 1 WHERE id = %s", account)
    assert page["ledger_ok"] is False
    row = next(a for a in page["accounts"] if a["id"] == account)
    assert (row["balance"], row["entries_total"]) == ("76.00", "75.00")
