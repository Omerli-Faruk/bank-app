package main

import "net/http"

type apiError struct {
	status  int
	code    string
	message string
}

var (
	errInternal           = apiError{http.StatusInternalServerError, "internal", "Something went wrong"}
	errNotFound           = apiError{http.StatusNotFound, "not_found", "Not found"}
	errEmailTaken         = apiError{http.StatusConflict, "email_taken", "This email is already registered"}
	errInvalidCredentials = apiError{http.StatusUnauthorized, "invalid_credentials", "Wrong email or password"}
	errNotLoggedIn        = apiError{http.StatusUnauthorized, "not_logged_in", "You are not logged in"}
	errTooManyAttempts    = apiError{http.StatusTooManyRequests, "too_many_attempts", "Too many wrong passwords. Try again in 15 minutes"}
	errCrossOrigin        = apiError{http.StatusForbidden, "cross_origin", "Request sent by another site"}
	errKeyReused          = apiError{http.StatusConflict, "idempotency_key_reused", "This key was already used for a different request."}
	errInsufficientFunds  = apiError{http.StatusUnprocessableEntity, "insufficient_funds", "Not enough money in the account"}
	errSameAccount        = apiError{http.StatusUnprocessableEntity, "same_account", "Choose two different accounts"}
	errForbidden          = apiError{http.StatusForbidden, "forbidden", "Admins only"}
)

func notFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, errNotFound)
}

func invalidInput(message string) apiError {
	return apiError{http.StatusBadRequest, "invalid_input", message}
}

func crossOrigin(w http.ResponseWriter, r *http.Request) {
	writeError(w, errCrossOrigin)
}
