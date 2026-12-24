package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
)

func newToken() string {
	b := make([]byte, 32)
	rand.Read(b)
	ticket := base64.RawURLEncoding.EncodeToString(b)
	return ticket
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	hash := hex.EncodeToString(sum[:])
	return hash
}
