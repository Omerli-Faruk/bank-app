package main

import (
	"log"
	"net/http"
)

type adminAccount struct {
	ID           int64   `json:"id"`
	Kind         string  `json:"kind"`
	Owner        *string `json:"owner"`
	Balance      string  `json:"balance"`
	EntriesTotal string  `json:"entries_total"`
}

func (s *server) listAllAccounts(w http.ResponseWriter, r *http.Request, u user) {
	if !u.IsAdmin {
		writeError(w, errForbidden)
		return
	}
	limit, before, err := s.readPaging(r)
	if err != nil {
		writeError(w, invalidInput(err.Error()))
		return
	}
	rows, err := s.db.QueryContext(r.Context(),
		`SELECT a.id, a.kind, u.name, a.balance, COALESCE((SELECT SUM(e.amount) FROM entries e WHERE e.account_id = a.id), 0.00) FROM accounts a LEFT JOIN users u ON u.id = a.user_id WHERE a.id < $1 ORDER BY a.id DESC LIMIT $2 + 1`, before, limit)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	defer rows.Close()
	accounts := []adminAccount{}
	for rows.Next() {
		var a adminAccount
		err = rows.Scan(&a.ID, &a.Kind, &a.Owner, &a.Balance, &a.EntriesTotal)
		if err != nil {
			log.Println(err)
			writeError(w, errInternal)
			return
		}
		accounts = append(accounts, a)
	}
	err = rows.Err()
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	var nextAccounts *int64
	if int64(len(accounts)) > limit {
		accounts = accounts[:limit]
		nextAccounts = &accounts[limit-1].ID
	}
	var ledgerOK bool
	err = s.db.QueryRowContext(r.Context(),
		`SELECT NOT EXISTS (
			SELECT 1 FROM accounts a
			WHERE a.balance <> COALESCE((SELECT SUM(e.amount) FROM entries e WHERE e.account_id = a.id), 0)
		)`).Scan(&ledgerOK)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accounts": accounts, "next_before": nextAccounts, "ledger_ok": ledgerOK})
}
