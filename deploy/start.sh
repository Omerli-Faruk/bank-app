#!/bin/sh
# Runs the Go backend and Caddy. If either one exits, the container exits.

/app/bank &
bank=$!
caddy run --config /app/Caddyfile &
caddy=$!

# Caddy stops first, so the requests it still holds can reach the backend.
stop() {
	kill -TERM "$caddy"
	wait "$caddy"
	kill -TERM "$bank"
	wait "$bank"
	exit 0
}
trap stop TERM INT

while kill -0 "$bank" 2>/dev/null && kill -0 "$caddy" 2>/dev/null; do
	sleep 1 &
	wait $!
done
exit 1
