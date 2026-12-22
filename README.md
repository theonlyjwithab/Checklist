# Packliste

Web-App zum Packen von Taschen: Vorlagen pflegen, pro Anlass eine Packliste starten und allein oder gemeinsam abhaken.

## Entwickeln

```sh
npm install
npm run dev     # App lokal starten
npm test        # Tests
npm run build   # Typprüfung und Build nach dist/
```

Aktuell läuft die App mit einem Demo-Backend (`src/backend/local.ts`): Daten liegen nur im Browser, und Passwörter werden **nicht geprüft**. Das erste Konto ist Admin. Zwei Personen lassen sich in zwei Tabs nachstellen. Für den echten Betrieb fehlt noch ein Server-Backend, das die Schnittstelle in `src/backend/types.ts` umsetzt.

## Startvorlagen

Neue Konten bekommen eine eigene Kopie von `src/data/startvorlagen.json`.
