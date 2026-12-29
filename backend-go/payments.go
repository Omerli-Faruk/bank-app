package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shopspring/decimal"
)

type transaction struct {
	ID            int64     `json:"id"`
	Kind          string    `json:"kind"`
	FromAccountID int64     `json:"from_account_id"`
	ToAccountID   int64     `json:"to_account_id"`
	Amount        string    `json:"amount"`
	CreatedAt     time.Time `json:"created_at"`
}

type payment struct {
	Kind          string          `json:"kind"`
	FromAccountID int64           `json:"from_account_id"`
	ToAccountID   int64           `json:"to_account_id"`
	Amount        decimal.Decimal `json:"amount"`
	UserID        int64           `json:"user_id"`
	Key           string          `json:"key"`
}

type depositRequest struct {
	Amount string `json:"amount"`
}

type transferRequest struct {
	FromAccountID int64  `json:"from_account_id"`
	ToAccountID   int64  `json:"to_account_id"`
	Amount        string `json:"amount"`
}

var amountPattern = regexp.MustCompile(`^[0-9]+(\.[0-9]{1,2})?$`)
var maxAmount = decimal.RequireFromString("1000000")
var minAmount = decimal.RequireFromString("0.00")

func parseAmount(text string) (decimal.Decimal, bool) {
	if !amountPattern.MatchString(text) {
		return decimal.Zero, false
	}

	amount, err := decimal.NewFromString(text)
	if err != nil {
		return decimal.Zero, false
	}

	if amount.GreaterThan(maxAmount) {
		return decimal.Zero, false
	}

	if amount.LessThanOrEqual(minAmount) {
		return decimal.Zero, false
	}

	return amount, true
}

func (s *server) moveMoney(ctx context.Context, p payment) (transaction, error) {
	var t transaction
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return t, err
	}
	defer tx.Rollback()

	_, err = tx.ExecContext(ctx, `SELECT id FROM accounts WHERE id IN($1,$2) ORDER BY id FOR UPDATE`, p.FromAccountID, p.ToAccountID)
	if err != nil {
		return t, err
	}

	err = tx.QueryRowContext(ctx,
		`INSERT INTO transactions (kind, from_account_id, to_account_id, amount, created_by, idempotency_key)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, kind, from_account_id, to_account_id, amount, created_at`,
		p.Kind, p.FromAccountID, p.ToAccountID, p.Amount, p.UserID, p.Key,
	).Scan(&t.ID, &t.Kind, &t.FromAccountID, &t.ToAccountID, &t.Amount, &t.CreatedAt)
	if err != nil {
		return t, err
	}

	t.CreatedAt = t.CreatedAt.UTC().Truncate(time.Second)
	_, err = tx.ExecContext(ctx,
		`INSERT INTO entries (transaction_id, account_id, amount) VALUES ($1, $2, $3)`,
		t.ID, t.FromAccountID, p.Amount.Neg(),
	)
	if err != nil {
		return t, err
	}

	_, err = tx.ExecContext(ctx,
		`UPDATE accounts SET balance = balance - $1 WHERE id = $2`,
		p.Amount, p.FromAccountID,
	)
	if err != nil {
		return t, err
	}

	_, err = tx.ExecContext(ctx,
		`INSERT INTO entries (transaction_id, account_id, amount) VALUES ($1, $2, $3)`,
		t.ID, p.ToAccountID, p.Amount,
	)
	if err != nil {
		return t, err
	}

	_, err = tx.ExecContext(ctx,
		`UPDATE accounts SET balance = balance + $1 WHERE id = $2`,
		p.Amount, p.ToAccountID,
	)
	if err != nil {
		return t, err
	}

	err = tx.Commit()
	if err != nil {
		return t, err
	}

	return t, nil
}

func (s *server) findTransaction(ctx context.Context, userID int64, key string) (transaction, error) {
	var t transaction
	err := s.db.QueryRowContext(ctx, `SELECT id, kind, from_account_id, to_account_id, amount, created_at FROM transactions WHERE created_by = $1 AND idempotency_key = $2`, userID, key).Scan(&t.ID, &t.Kind, &t.FromAccountID, &t.ToAccountID, &t.Amount, &t.CreatedAt)
	if err != nil {
		return t, err
	}
	t.CreatedAt = t.CreatedAt.UTC().Truncate(time.Second)
	return t, nil
}

func (s *server) moveCash(w http.ResponseWriter, r *http.Request, u user, kind string) {
	var a depositRequest
	accountID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, errNotFound)
		return
	}

	key := r.Header.Get("Idempotency-Key")
	if key == "" || len(key) > 100 {
		writeError(w, invalidInput("Idempotency-Key must be 1 to 100 characters"))
		return
	}
	err = json.NewDecoder(r.Body).Decode(&a)
	if err != nil {
		writeError(w, invalidInput("Body must be JSON with amount as a string"))
		return
	}
	amount, ok := parseAmount(a.Amount)
	if !ok {
		writeError(w, invalidInput("Amount must be between 0.01 and 1000000, with at most two decimals"))
		return
	}
	var owned bool
	err = s.db.QueryRowContext(r.Context(), `SELECT EXISTS (SELECT 1 from accounts WHERE id = $1 AND user_id = $2 )`, accountID, u.ID).Scan(&owned)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	if !owned {
		writeError(w, errNotFound)
		return
	}
	var deskID int64
	err = s.db.QueryRowContext(r.Context(), `SELECT id FROM accounts WHERE kind = 'cash'`).Scan(&deskID)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	p := payment{Kind: kind, FromAccountID: deskID, ToAccountID: accountID, Amount: amount, UserID: u.ID, Key: key}
	if p.Kind == "withdrawal" {
		p = payment{Kind: kind, FromAccountID: accountID, ToAccountID: deskID, Amount: amount, UserID: u.ID, Key: key}
	}

	s.pay(w, r, p)
}

func (s *server) deposit(w http.ResponseWriter, r *http.Request, u user) {
	s.moveCash(w, r, u, "deposit")
}
func (s *server) withdraw(w http.ResponseWriter, r *http.Request, u user) {
	s.moveCash(w, r, u, "withdrawal")
}

func (s *server) transfer(w http.ResponseWriter, r *http.Request, u user) {
	var t transferRequest
	key := r.Header.Get("Idempotency-Key")
	if len(key) > 100 || key == "" {
		writeError(w, invalidInput("Idempotency-Key must be 1 to 100 characters"))
		return
	}
	err := json.NewDecoder(r.Body).Decode(&t)
	if err != nil {
		writeError(w, invalidInput("Body must be JSON with two account ids and an amount as a string"))
		return
	}
	amount, ok := parseAmount(t.Amount)
	if !ok {
		writeError(w, invalidInput("Amount must be between 0.01 and 1000000, with at most two decimals"))
		return
	}
	if t.FromAccountID == t.ToAccountID {
		writeError(w, errSameAccount)
		return
	}
	var owned bool
	err = s.db.QueryRowContext(r.Context(), `SELECT EXISTS (SELECT 1 from accounts WHERE id = $1 AND user_id = $2 )`, t.FromAccountID, u.ID).Scan(&owned)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	if !owned {
		writeError(w, errNotFound)
		return
	}
	var found bool
	err = s.db.QueryRowContext(r.Context(), `SELECT EXISTS (SELECT 1 from accounts WHERE id = $1 AND kind = 'customer' )`, t.ToAccountID).Scan(&found)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	if !found {
		writeError(w, errNotFound)
		return
	}

	p := payment{Kind: "transfer", FromAccountID: t.FromAccountID, ToAccountID: t.ToAccountID, Amount: amount, UserID: u.ID, Key: key}

	s.pay(w, r, p)

}

func (s *server) pay(w http.ResponseWriter, r *http.Request, p payment) {
	t, err := s.moveMoney(r.Context(), p)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			tx, err := s.findTransaction(r.Context(), p.UserID, p.Key)
			if err != nil {
				log.Println(err)
				writeError(w, errInternal)
				return
			}
			if tx.Kind == p.Kind && tx.ToAccountID == p.ToAccountID && tx.FromAccountID == p.FromAccountID && tx.Amount == p.Amount.StringFixed(2) {
				writeJSON(w, http.StatusOK, tx)
				return
			}
			writeError(w, errKeyReused)
			return
		}
		if errors.As(err, &pgErr) && pgErr.Code == "23514" {
			writeError(w, errInsufficientFunds)
			return
		}
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	writeJSON(w, http.StatusCreated, t)
}
