package main

import (
	"errors"
	"math"
	"net/http"
	"strconv"
)

func (s *server) readPaging(r *http.Request) (limit int64, before int64, err error) {
	limit = 20
	limitText := r.URL.Query().Get("limit")
	if limitText != "" {
		limit, err = strconv.ParseInt(limitText, 10, 64)
		if err != nil || limit < 1 || limit > 100 {
			return 0, 0, errors.New("limit must be 1 to 100")
		}
	}
	before = math.MaxInt64
	beforeText := r.URL.Query().Get("before")
	if beforeText != "" {
		before, err = strconv.ParseInt(beforeText, 10, 64)
		if err != nil || before < 1 {
			return 0, 0, errors.New("before must be a positive number")
		}
	}
	return limit, before, err
}
