package main

import (
	"log"
	"net/http"
)

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	err := s.db.PingContext(r.Context())
	if err != nil {
		log.Println(err)
		writeError(w, errInternal)
		return
	}

	response := map[string]string{"backend": "go"}
	writeJSON(w, 200, response)
}
