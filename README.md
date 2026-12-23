# Packliste

Web-App zum Packen von Taschen: Vorlagen pflegen, pro Anlass eine Packliste starten und allein oder gemeinsam abhaken.

Aufbau und Anmeldung folgen TrainWise, die App ist aber eigenständig: eigene Container, eigene Datenbank, eigene Konten.

| Baustein | Technik | Ordner |
| --- | --- | --- |
| App im Browser | React, TypeScript | `frontend/` |
| Webserver | Caddy | `Caddyfile` |
| Backend | Python, FastAPI | `backend/` |
| Datenbank | SQLite, eine Datei | Docker-Volume `packliste_daten` |

Gedacht für Heimnetz oder VPN. Für den offenen Betrieb im Internet fehlen noch ein zweiter Faktor und eine Bremse je Konto.

## Auf dem Server einrichten

```sh
git clone https://github.com/theonlyjwithab/Checklist.git packliste
cd packliste
cp .env.example .env      # Servername oder IP-Adresse und Port eintragen
docker compose up -d --build
docker compose exec backend python -m packliste.cli create-user Eljo
```

Das erste Konto wird Admin. Danach ist die App unter `https://<Servername>:8444` erreichbar, und weitere Personen bekommen ihren Link über „Verwaltung“.

Im Heimnetz stellt Caddy das Zertifikat selbst aus, deshalb warnt der Browser zunächst. Die Warnung verschwindet, wenn dieses Stammzertifikat auf den Geräten installiert ist:

```sh
docker compose cp web:/data/caddy/pki/authorities/local/root.crt packliste-root.crt
```

### Betrieb

```sh
# Aktualisieren
git pull && docker compose up -d --build

# Admin hat das Passwort vergessen
docker compose exec backend python -m packliste.cli set-password Eljo

# Datenbank sichern
docker compose exec backend python -c "import sqlite3; sqlite3.connect('/data/packliste.db').execute(\"VACUUM INTO '/data/sicherung.db'\")"
docker compose cp backend:/data/sicherung.db "packliste-$(date +%F).db"
docker compose exec backend rm /data/sicherung.db
```

## Entwickeln

```sh
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest
.venv/bin/python -m packliste.cli create-user Eljo
PACKLISTE_INSECURE_COOKIE=1 .venv/bin/uvicorn packliste.app:app --reload

cd frontend               # in einem zweiten Terminal
npm install
npm test
npm run dev
```

`npm run build:demo` baut in `frontend/dist-demo/` eine Vorschau als einzelne HTML-Datei. Sie läuft ohne Server mit Beispieldaten im Browser und prüft keine Passwörter.

Alle Endpunkte verlangen eine Sitzung, außer denen im Router `public` (`backend/packliste/app.py`). Ein Test prüft das für jeden Endpunkt.

Die Gestaltung folgt dem [Design-Guide](https://claude.ai/artifact/KeLpakqFpz71cXZrjEiRPW). `frontend/src/grundlage.css` ist dessen Grundlage und enthält alle Farben und Bausteine, `app.css` nur Ergänzungen daraus.

Neue Konten bekommen eine eigene Kopie von `backend/packliste/startvorlagen.json`.
