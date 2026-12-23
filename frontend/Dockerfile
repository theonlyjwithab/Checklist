# Aus dem Hauptordner bauen, siehe docker-compose.yml.
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Die Typprüfung umfasst auch demo/, das die Startvorlagen des Backends einliest.
COPY backend/packliste/startvorlagen.json /backend/packliste/startvorlagen.json
RUN npm run build

# Caddy mit DNS-Modul für DuckDNS (Let's Encrypt ohne offenen Port, siehe Caddyfile).
# Gleiche Schritte wie bei TrainWise, damit der Pi den Build aus dem Cache nehmen kann.
FROM caddy:2-builder AS caddy
# Nur 2 Kerne: senkt die Spitzenlast beim Kompilieren auf dem Pi.
ENV GOMAXPROCS=2 GOFLAGS=-p=2
RUN xcaddy build --with github.com/caddy-dns/duckdns

FROM caddy:2-alpine
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
