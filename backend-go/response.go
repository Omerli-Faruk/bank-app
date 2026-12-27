package main

import (
	"encoding/json"
	"net/http"
)

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	response := map[string]any{"data": data}
	json.NewEncoder(w).Encode(response)
}

func writeError(w http.ResponseWriter, e apiError) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(e.status)
	response := map[string]any{"error": map[string]string{"code": e.code, "message": e.message}}
	json.NewEncoder(w).Encode(response)
}
