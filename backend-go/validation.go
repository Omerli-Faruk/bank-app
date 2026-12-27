package main

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// registerProblem returns what is wrong with the form, or "" when it is fine.
func registerProblem(name, email, password string) string {
	beforeAt, afterAt, hasAt := strings.Cut(email, "@")

	switch {
	case name == "":
		return "Name is required"
	case utf8.RuneCountInString(name) > 100:
		return "Name must be at most 100 characters"
	case len(email) > 254:
		return "Email is too long"
	case !hasAt || beforeAt == "" || afterAt == "" || strings.Contains(afterAt, "@"):
		return "Email is not valid"
	case strings.ContainsFunc(password, unicode.IsSpace):
		return "Password must not contain spaces"
	case utf8.RuneCountInString(password) < 8:
		return "Password must be at least 8 characters"
	case len(password) > 72: // the bcrypt limit is in bytes
		return "Password must be at most 72 bytes"
	}

	return ""
}
