# Bank app

A small bank: accounts, deposits and transfers on a double-entry ledger. Two backends, one in Go and one in Python (Flask), serve the same [API](docs/api.md) on the same PostgreSQL database.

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
