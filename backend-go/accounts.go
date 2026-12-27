package main

import (
	"log"
	"net/http"
	"time"
)

type account struct {
	ID        int64     `json:"id"`
	Balance   string    `json:"balance"`
	CreatedAt time.Time `json:"created_at"`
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
