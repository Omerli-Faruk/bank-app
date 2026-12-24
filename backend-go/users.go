package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

type registerRequest struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type user struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Email   string `json:"email"`
	IsAdmin bool   `json:"is_admin"`
}

func (s *server) register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	err := json.NewDecoder(r.Body).Decode(&req)
	if err != nil {
		writeError(w, invalidInput("Invalid JSON"))
		return
	}
	name := strings.TrimSpace(req.Name)
	email := strings.TrimSpace(strings.ToLower(req.Email))
	password := req.Password

	if problem := registerProblem(name, email, password); problem != "" {
		writeError(w, invalidInput(problem))
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), 12)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	var id int64
	var isAdmin bool
	err = s.db.QueryRowContext(r.Context(),
		`INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, is_admin`, name, email, string(hash)).Scan(&id, &isAdmin)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeError(w, errEmailTaken)
			return
		}
		log.Println(err)
		writeError(w, errInternal)
		return
	}

	res := map[string]any{"id": id, "name": name, "email": email, "is_admin": isAdmin}
	writeJSON(w, http.StatusCreated, res)
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var login loginRequest
	err := json.NewDecoder(r.Body).Decode(&login)
	if err != nil {
		writeError(w, invalidInput("Invalid JSON"))
		return
	}
	email := strings.TrimSpace(strings.ToLower(login.Email))
	password := login.Password

	var id int64
	var name string
	var hash string
	var isAdmin bool
	err = s.db.QueryRowContext(r.Context(),
		`SELECT id, name, password_hash, is_admin FROM users WHERE email = $1`, email).Scan(&id, &name, &hash, &isAdmin)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, errInvalidCredentials)
		return
	}
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	err = bcrypt.CompareHashAndPassword([]byte(hash), []byte(password))
	if err != nil {
		writeError(w, errInvalidCredentials)
		return
	}
	token := newToken()
	_, err = s.db.ExecContext(r.Context(),
		`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '7 days')`, hashToken(token), id)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    token,
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
	res := map[string]any{"id": id, "is_admin": isAdmin, "name": name, "email": email}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) me(w http.ResponseWriter, r *http.Request) {
	var me user
	cookie, err := r.Cookie("session")
	if err != nil {
		writeError(w, errNotLoggedIn)
		return
	}
	var customerID int64
	err = s.db.QueryRowContext(r.Context(),
		`SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()`,
		hashToken(cookie.Value)).Scan(&customerID)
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
		`SELECT id, name, email, is_admin FROM users WHERE id = $1`, customerID).Scan(&me.ID, &me.Name, &me.Email, &me.IsAdmin)
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	writeJSON(w, http.StatusOK, me)
}

func (s *server)logOut(w http.ResponseWriter, r *http.Request){
	cookie, err := r.Cookie("session")
	if err != nil {
		writeError(w, errNotLoggedIn)
		return
	}
	_, err = s.db.ExecContext(r.Context(), `DELETE FROM sessions WHERE token_hash = $1 `, hashToken(cookie.Value))
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
	w.WriteHeader(http.StatusNoContent)
}