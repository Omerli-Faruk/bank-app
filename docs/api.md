# API

Both backends serve exactly this API. The Go backend listens on port 8080, the Flask backend on port 5000.

## Common rules

Successful responses:

```json
{"data": {"id": 1}}
```

Errors:

```json
{"error": {"code": "insufficient_funds", "message": "Not enough money in the account"}}
```

- Clients and tests rely on `code`. `message` is for people.
- Money is a string with two decimals: `"12.50"`. A request may send `"12"`, `"12.5"` or `"12.50"`. The amount must be above zero and at most `"1000000.00"`. A JSON number, a sign, an exponent or a third decimal is `invalid_input`.
- Times are UTC: `"2026-01-31T09:30:00Z"`.
- IDs are JSON numbers.
- Every response has an `X-Request-ID` header. The server log line of that request has the same value.
- A state-changing request sent by another site is refused with `403 cross_origin`.

### Session

`POST /login` sets the cookie `session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, 7 days. The value is a random token of 32 bytes, base64url without padding. The `sessions` table stores the SHA-256 of that text in lowercase hex, so a session opened in one backend works in the other.

Passwords are hashed with bcrypt, cost 12.

### Idempotency

`POST /accounts/{id}/deposit`, `POST /accounts/{id}/withdraw` and `POST /transfers` require an `Idempotency-Key` header of 1 to 100 characters. The client creates one key per payment and sends the same key when it retries.

| Case | Response |
|---|---|
| New key | `201`, the transaction is created |
| Same user, same key, same request | `200`, the first transaction, no money moves |
| Same user, same key, different request | `409 idempotency_key_reused` |

### Error codes

| Status | Code | When |
|---|---|---|
| 400 | `invalid_input` | Broken JSON, missing or invalid field, header or query value |
| 401 | `invalid_credentials` | Wrong email or password. Same answer for both |
| 401 | `not_logged_in` | No session, or it has expired |
| 403 | `cross_origin` | Request sent by another site |
| 403 | `forbidden` | The user is not an admin |
| 404 | `not_found` | No such address or account, or the account belongs to someone else |
| 409 | `email_taken` | The email is already registered |
| 409 | `idempotency_key_reused` | See above |
| 422 | `insufficient_funds` | The balance is lower than the amount |
| 422 | `same_account` | Sender and receiver are the same account |
| 429 | `too_many_attempts` | 5 wrong passwords in a row lock the email for 15 minutes |
| 500 | `internal` | Anything unexpected. Details go only to the log |

## Endpoints

Everything except `/health`, `/register` and `/login` needs a session.

### `GET /health`

`200` when the database answers.

```json
{"data": {"backend": "go"}}
```

`backend` is `"go"` or `"python"`. This is the only value that differs between the two.

### `POST /register`

```json
{"name": "Alice", "email": "alice@example.com", "password": "correct-horse"}
```

- `name`: 1 to 100 characters after trimming spaces.
- `email`: trimmed and lowercased, at most 254 characters, with one `@` and text on both sides.
- `password`: at least 8 characters, at most 72 bytes (the bcrypt limit), no spaces or other whitespace.

`201`. It does not log the user in.

```json
{"data": {"id": 1, "name": "Alice", "email": "alice@example.com", "is_admin": false}}
```

### `POST /login`

```json
{"email": "alice@example.com", "password": "correct-horse"}
```

`200`, sets the cookie and returns the user as in `/register`. A successful login resets the count of wrong passwords.

### `POST /logout`

`204`. Deletes the session row and the cookie.

### `GET /me`

`200`, the user as in `/register`.

### `GET /accounts`

`200`, the user's own accounts, oldest first.

```json
{"data": [{"id": 2, "balance": "400.00", "created_at": "2026-01-31T09:30:00Z"}]}
```

### `POST /accounts`

No body. `201`, one account as above with balance `"0.00"`.

### `POST /accounts/{id}/deposit`

Own account only. Needs `Idempotency-Key`.

```json
{"amount": "500.00"}
```

`201` or `200`:

```json
{"data": {"id": 7, "kind": "deposit", "from_account_id": 1, "to_account_id": 2, "amount": "500.00", "created_at": "2026-01-31T09:30:00Z"}}
```

### `POST /accounts/{id}/withdraw`

The same as a deposit in the other direction: from the account to cash, with `"kind": "withdrawal"`. More than the balance is `insufficient_funds`.

### `POST /transfers`

`from_account_id` must be the user's own account. `to_account_id` can be any customer account; the cash account is `not_found`. Needs `Idempotency-Key`.

```json
{"from_account_id": 2, "to_account_id": 3, "amount": "100.00"}
```

`201` or `200`, a transaction as above with `"kind": "transfer"`.

### `GET /accounts/{id}/entries?limit=20&before=41`

Own account only, newest first. `limit` is 1 to 100, default 20. `before` returns entries with a smaller id.

```json
{
  "data": {
    "entries": [
      {"id": 40, "transaction_id": 20, "kind": "transfer", "other_account_id": 3, "amount": "-100.00", "created_at": "2026-01-31T09:30:00Z"}
    ],
    "next_before": 40
  }
}
```

`next_before` is `null` on the last page.

### `GET /admin/accounts?limit=20&before=41`

Admins only. All accounts including cash, newest first, with the same paging.

```json
{
  "data": {
    "ledger_ok": true,
    "accounts": [
      {"id": 2, "kind": "customer", "owner": "Alice", "balance": "400.00", "entries_total": "400.00"}
    ],
    "next_before": null
  }
}
```

`owner` is `null` for the cash account. `ledger_ok` is `true` when every account's balance, on all pages, equals the sum of its entries.
