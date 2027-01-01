package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

type server struct {
	db           *sql.DB
	secureCookie bool
}

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		log.Println(err)
	}

	url := os.Getenv("DATABASE_URL")
	addr := os.Getenv("LISTEN_ADDR")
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

	s := &server{db: db, secureCookie: os.Getenv("COOKIE_SECURE") == "true"}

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

	log.Println("listening on ", addr)
	protection := http.NewCrossOriginProtection()
	protection.SetDenyHandler(http.HandlerFunc(crossOrigin))
	srv := &http.Server{
		Addr:    addr,
		Handler: withRequestID(protection.Handler(mux)),
	}
	go func() {
		err := srv.ListenAndServe()
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
	closing, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	err = srv.Shutdown(closing)
	if err != nil {
		log.Println(err)
	}
}
