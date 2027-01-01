package main

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"log"
	"net/http"
)

func (s *server) requireUser(next func(w http.ResponseWriter, r *http.Request, u user)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var me user
		cookie, err := r.Cookie("session")
		if err != nil {
			writeError(w, errNotLoggedIn)
			return
		}

		var customerID int64
		err = s.db.QueryRowContext(r.Context(),
			`SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()`,
			hashToken(cookie.Value),
		).Scan(&customerID)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, errNotLoggedIn)
			return
		}

		if err != nil {
			log.Println(err)
			writeError(w, errInternal)
			return
		}

		err = s.db.QueryRowContext(r.Context(),
			`SELECT id, name, email, is_admin FROM users WHERE id = $1`,
			customerID,
		).Scan(&me.ID, &me.Name, &me.Email, &me.IsAdmin)
		if err != nil {
			log.Println(err)
			writeError(w, errInternal)
			return
		}

		next(w, r, me)
	}
}

func withRequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		random := rand.Text()
		w.Header().Set("X-Request-ID", random)
		next.ServeHTTP(w, r)
		log.Println(random, r.Method, r.URL.Path)
	})
}
