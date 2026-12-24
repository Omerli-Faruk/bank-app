package main

import "net/http"

type apiError struct{
	status int
	code string
	message string
}

var (
	errInternal = apiError{http.StatusInternalServerError, "internal", "Something went wrong"}
	errNotFound = apiError{http.StatusNotFound, "not_found", "Not found"}
	errEmailTaken = apiError{http.StatusConflict, "email_taken", "This email is already registered"}
)

func notFound(w http.ResponseWriter, r *http.Request){
	writeError(w, errNotFound)
}

func invalidInput(message string) apiError {
	return apiError{http.StatusBadRequest, "invalid_input", message}
}
