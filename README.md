# Bank app

A small bank: accounts, deposits, withdrawals and transfers on a double-entry ledger. Two backends, one in Go and one in Python (Flask), serve the same [API](docs/api.md) on the same PostgreSQL database.

## Database

```
cp .env.example .env
docker compose up -d --wait
```

PostgreSQL listens on `localhost:5433`. The tables come from [db/schema.sql](db/schema.sql), which runs only on the first start. After changing it, delete the data and start again:

```
docker compose down -v
docker compose up -d --wait
```

To make a registered user an admin:

```
docker compose exec db psql -U bank -c "UPDATE users SET is_admin = true WHERE email = 'alice@example.com'"
```

## Frontend

```
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Go and Python buttons choose the backend: the dev server passes `/go` to port 8080 and `/py` to port 5000, so the browser talks to a single origin and no CORS setup is needed.

`npm run dev:fake` runs the same screens on made-up data, without a backend.

## Tests

The same tests run against either backend. They need the database and a running backend.

```
python -m venv .venv
.venv\Scripts\python -m pip install -r tests/requirements.txt
.venv\Scripts\python -m pytest tests --backend go
```

`--backend` is `go`, `py` or `both`. With `both`, the concurrency tests split the payments between the two backends. The files are numbered in the order the features build on each other, so one part can be tested alone:

```
.venv\Scripts\python -m pytest tests/test_1_server.py --backend go
```

The tests add users with `test-...@example.com` addresses and leave them in the database, because ledger entries cannot be deleted. If a bug has left the ledger out of balance, reset the database as described above.
