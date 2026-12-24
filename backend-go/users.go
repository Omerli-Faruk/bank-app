package main

import (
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