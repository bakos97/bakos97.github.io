# Skål 🍻

Tell øl og drinker med gjengen. Øl = 1 poeng, drink = 1,5 poeng.
Merker for milepæler og tempo (f.eks. 3 enheter innen én time), toppliste for
i kveld / uke / totalt, og aktivitetsfeed. Kan legges til på hjemskjermen på iPhone
og oppfører seg som en app.

- Frontend: `index.html`, `app.css`, `app.js` (vanilla, ingen build)
- API: Vercel Functions i `api/` (Node, ingen avhengigheter)
- Database: Upstash Redis via Vercel Marketplace (REST)

## Deploy på Vercel

1. **Add New → Project** og importer dette repoet. Framework preset: *Other*. Ingen build-kommando.
2. I prosjektet: **Storage → Create Database → Upstash (Redis)** og koble den til prosjektet.
   Det setter `KV_REST_API_URL` og `KV_REST_API_TOKEN` (eller `UPSTASH_REDIS_REST_*`) automatisk.
3. Valgfritt: sett miljøvariabelen `GROUP_CODE` (f.eks. `pils2026`). Da må nye brukere oppgi
   koden for å registrere seg, og utenforstående ser ikke topplista.
4. Redeploy etter at databasen/variablene er lagt til.

## Lokalt

```bash
node dev-server.mjs   # http://localhost:3000, bruker minnelager uten KV-variabler
```

## På iPhone

Åpne siden i Safari → Del → «Legg til på Hjem-skjerm».
