package main

import (
	"database/sql"
	"log"
	"net/http"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

type server struct {
	db *sql.DB
}

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		log.Fatal(err)
	}

	url := os.Getenv("DATABASE_URL")
	db, err := sql.Open("pgx", url)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	err = db.Ping()
	if err != nil {
		log.Fatal(err)
	}

	log.Print("database connected")

	s := &server{db: db}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("/", notFound)
	mux.HandleFunc("POST /register", s.register)
	mux.HandleFunc("POST /login", s.login)
	mux.HandleFunc("GET /me", s.requireUser(s.me))
	mux.HandleFunc("POST /logout", s.logOut)
	mux.HandleFunc("POST /accounts", s.requireUser(s.createAccount))
	mux.HandleFunc("GET /accounts", s.requireUser(s.listAccounts))
	mux.HandleFunc("POST /accounts/{id}/withdraw", s.requireUser(s.withdraw))
	mux.HandleFunc("POST /accounts/{id}/deposit", s.requireUser(s.deposit))
	mux.HandleFunc("POST /transfers", s.requireUser(s.transfer))
	mux.HandleFunc("GET /accounts/{id}/entries", s.requireUser(s.listEntries))
	mux.HandleFunc("GET /admin/accounts", s.requireUser(s.listAllAccounts))

	log.Println("listening on http://localhost:8080")
	protection := http.NewCrossOriginProtection()
	protection.SetDenyHandler(http.HandlerFunc(crossOrigin))
	log.Fatal(http.ListenAndServe("127.0.0.1:8080", protection.Handler(mux)))

}
