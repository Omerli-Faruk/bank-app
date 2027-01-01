FROM node:22-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_BACKENDS=go
RUN npm run build

FROM golang:1.26-alpine AS backend
WORKDIR /src
COPY backend-go/go.mod backend-go/go.sum ./
RUN go mod download
COPY backend-go/ ./
RUN CGO_ENABLED=0 go build -o /bank .

FROM caddy:2-alpine
# Port 8000 needs no extra rights, and some hosts refuse programs that ask for them.
RUN setcap -r /usr/bin/caddy
WORKDIR /app
COPY --from=backend /bank ./
COPY --from=frontend /src/dist ./public
COPY deploy/Caddyfile deploy/start.sh ./
ENV LISTEN_ADDR=127.0.0.1:8080 COOKIE_SECURE=true
USER nobody
EXPOSE 8000
CMD ["sh", "/app/start.sh"]
