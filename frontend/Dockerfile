# Aus dem Hauptordner bauen, siehe docker-compose.yml.
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Die Typprüfung umfasst auch demo/, das die Startvorlagen des Backends einliest.
COPY backend/packliste/startvorlagen.json /backend/packliste/startvorlagen.json
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
