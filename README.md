# Bank app

Live demo: https://omerlibank.vercel.app

A small bank app. You can open accounts, deposit and withdraw money, and transfer money between accounts. All transactions are recorded in a double-entry ledger.

The backend is in Go. A Python (Flask) version with the same endpoints is planned.

The Go backend is mostly written by hand. The rest was made with AI.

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

## Go backend

```
cd backend-go
go run .
```

It reads its settings from `.env` and listens on `localhost:8080`. The endpoints are listed in [docs/api.md](docs/api.md).

## Frontend

```
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The buttons let you switch between the Go and Python backends. The Python backend isn't implemented yet. The dev server passes `/go` to port 8080 and `/py` to port 5000, so the browser talks to a single origin and no CORS setup is needed.

`npm run dev:fake` runs the same screens on made-up data, without a backend.

## Docker image

The image holds the built frontend and the Go backend, served on port 8000:

```
docker build -t bank-app .
docker run -p 8000:8000 -e DATABASE_URL=postgres://... bank-app
```

The session cookie is sent only over HTTPS. To log in over plain HTTP, add `-e COOKIE_SECURE=false`. The database needs the tables from [db/schema.sql](db/schema.sql).

## Tests

The tests talk to a backend over HTTP, so the same tests will run against the Flask backend. They need the database and a running backend.

```
python -m venv .venv
.venv\Scripts\python -m pip install -r tests/requirements.txt
.venv\Scripts\python -m pytest tests --backend go
```

`--backend` is `go`, `py` or `both`. With `both`, the concurrency tests split the payments between the two backends. You can also run tests for a specific part:

```
.venv\Scripts\python -m pytest tests/test_1_server.py --backend go
```

Test users are left in the database because ledger entries cannot be deleted. If the ledger becomes unbalanced due to a bug, reset the database using the commands above.
