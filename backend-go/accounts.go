package main

import (
	"context"
	"log"
	"math"
	"net/http"
	"strconv"
	"time"
)

type account struct {
	ID        int64     `json:"id"`
	Balance   string    `json:"balance"`
	CreatedAt time.Time `json:"created_at"`
}

type entry struct {
	ID             int64     `json:"id"`
	TransactionID  int64     `json:"transaction_id"`
	Kind           string    `json:"kind"`
	OtherAccountID int64     `json:"other_account_id"`
	Amount         string    `json:"amount"`
	CreatedAt      time.Time `json:"created_at"`
}

func (s *server) createAccount(w http.ResponseWriter, r *http.Request, u user) {
	var a account
	err := s.db.QueryRowContext(r.Context(),
		`INSERT INTO accounts (user_id) VALUES ($1) RETURNING id, balance, created_at`,
		u.ID,
	).Scan(&a.ID, &a.Balance, &a.CreatedAt)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}

	a.CreatedAt = a.CreatedAt.UTC().Truncate(time.Second)
	writeJSON(w, http.StatusCreated, a)
}

func (s *server) listAccounts(w http.ResponseWriter, r *http.Request, u user) {
	acc := []account{}
	rows, err := s.db.QueryContext(r.Context(),
		`SELECT id,balance,created_at FROM accounts WHERE user_id = $1 ORDER BY id`,
		u.ID,
	)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	defer rows.Close()

	for rows.Next() {
		var a account
		err = rows.Scan(&a.ID, &a.Balance, &a.CreatedAt)
		if err != nil {
			log.Println(err)
			writeError(w, errInternal)
			return
		}

		a.CreatedAt = a.CreatedAt.UTC().Truncate(time.Second)
		acc = append(acc, a)
	}

	err = rows.Err()
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}

	writeJSON(w, http.StatusOK, acc)
}

func (s *server) ownsAccount(ctx context.Context, accountID int64, userID int64) (bool, error) {
	var owned bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 from accounts WHERE id = $1 AND user_id = $2 )`, accountID, userID).Scan(&owned)
	return owned, err
}

func (s *server) listEntries(w http.ResponseWriter, r *http.Request, u user) {
	accountID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, errNotFound)
		return
	}
	owned, err := s.ownsAccount(r.Context(), accountID, u.ID)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	if !owned {
		writeError(w, errNotFound)
		return
	}
	var limit int64 = 20
	limitText := r.URL.Query().Get("limit")
	if limitText != "" {
		limit, err = strconv.ParseInt(limitText, 10, 64)
		if err != nil || limit < 1 || limit > 100 {
			writeError(w, invalidInput("limit must be 1 to 100"))
			return
		}
	}
	var before int64 = math.MaxInt64
	beforeText := r.URL.Query().Get("before")
	if beforeText != "" {
		before, err = strconv.ParseInt(beforeText, 10, 64)
		if err != nil || before < 1 {
			writeError(w, invalidInput("before must be a positive number"))
			return
		}
	}
	rows, err := s.db.QueryContext(r.Context(),
		`SELECT e.id, e.transaction_id, e.amount, tx.kind, tx.created_at, tx.from_account_id, tx.to_account_id FROM entries e JOIN transactions tx ON tx.id = e.transaction_id WHERE e.account_id = $1 AND e.id < $3 ORDER BY e.id DESC LIMIT $2 + 1`, accountID, limit, before)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	defer rows.Close()
	entries := []entry{}
	for rows.Next() {
		var e entry
		var fromAccount int64
		var toAccount int64
		err = rows.Scan(&e.ID, &e.TransactionID, &e.Amount, &e.Kind, &e.CreatedAt, &fromAccount, &toAccount)
		if err != nil {
			log.Println(err)
			writeError(w, errInternal)
			return
		}
		if fromAccount == accountID {
			e.OtherAccountID = toAccount
		} else {
			e.OtherAccountID = fromAccount
		}
		e.CreatedAt = e.CreatedAt.UTC().Truncate(time.Second)
		entries = append(entries, e)
	}
	err = rows.Err()
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	var nextEntries *int64
	if int64(len(entries)) > limit {
		entries = entries[:limit]
		nextEntries = &entries[limit-1].ID
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries, "next_before": nextEntries})
}
