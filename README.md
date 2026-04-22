# 🦍🏓 KING PONG

**Het Zomertornooi 2026** — een ping pong-toernooi app met volledige Donkey Kong arcade-esthetiek.

Gebouwd voor een zomer lang competitieve ping pong, waaruit aan het einde één **KING PONG** gekroond wordt.

```
  ╔══════════════════════════════════════╗
  ║       K I N G   P O N G              ║
  ║       Summer Tournament 2026         ║
  ║       1 May → 1st weekend of Sept    ║
  ╚══════════════════════════════════════╝
```

## ✨ Wat doet de app?

- 🎮 **Vrij toegankelijke registratie** — vrienden kiezen een naam, een Donkey Kong-karakter en geven een email op
- 🎲 **Automatisch speelschema** — genereert groepsfase op basis van het aantal geregistreerde spelers
- 🏆 **Live standings** — real-time groepsstand met punten, onderlinge saldi, etc.
- 🪜 **Knockout bracket** — top 2 uit elke groep gaat door naar een knockout-fase, afgesloten met een grote finale
- 👑 **Champion-display** — de winnaar van de finale wordt gekroond tot **KING PONG**
- 📧 **Email-lijst** — wordt opgeslagen zodat je later zelf updates kan versturen via je eigen email-tool
- 🎨 **Retro arcade UI** — CRT scanlines, pixel fonts, rollende barrels, alles in de Donkey Kong kleurenpalet

## 🚀 Snel starten (lokaal)

**Vereisten:** Node.js 18+ ([download hier](https://nodejs.org))

```bash
# Clone dit project
git clone <jouw-repo-url>
cd king-pong

# Installeer dependencies
npm install

# Start de server
npm start
```

Open daarna [http://localhost:3000](http://localhost:3000) in je browser.

Standaard admin-wachtwoord: **`kingpong`** (pas dit aan via de `ADMIN_PASSWORD` environment variable!)

## 🌐 Hosten in GitHub Codespaces

1. Open dit repo op GitHub
2. Klik op **Code → Codespaces → Create codespace on main**
3. In de terminal:
   ```bash
   npm install
   npm start
   ```
4. Codespaces opent automatisch de browser op poort 3000

## 🐳 Hosten met Docker

```bash
docker build -t king-pong .
docker run -d -p 3000:3000 \
  -e ADMIN_PASSWORD=mijnwachtwoord \
  -v $(pwd)/data:/app/data \
  king-pong
```

## ☁️ Deployen naar Railway / Render / Fly.io

Het project werkt out-of-the-box op elke Node.js-hosting. Zorg dat je:

- `ADMIN_PASSWORD` zet als environment variable
- Een persistent volume mount op `/app/data` (voor de SQLite database)

**Railway (snelste optie):**
1. Push naar GitHub
2. Maak een nieuw project op [railway.app](https://railway.app) → Deploy from GitHub
3. Voeg `ADMIN_PASSWORD` toe als variable
4. Voeg een volume toe gemount op `/app/data`

## 📋 Hoe te gebruiken

### Fase 1: Registratie (nu tot 1 mei)
1. Deel de URL met je vrienden
2. Iedereen klikt op **REGISTREER**, kiest een naam, een karakter en vult email in

### Fase 2: Schema genereren (op 1 mei)
1. Ga naar het **BEHEER**-tabblad en log in
2. Klik **GENEREER SPEELSCHEMA**
3. De app bepaalt automatisch het aantal groepen op basis van aantal spelers:
   - 3-5 spelers: 1 groep (top 4 naar halve finale)
   - 6-8 spelers: 2 groepen
   - 9-12 spelers: 3 groepen
   - 13-16 spelers: 4 groepen
   - etc.

### Fase 3: Groepsfase (mei — augustus)
1. Speel wedstrijden met je vrienden
2. De beheerder gaat naar **BEHEER → Invoeren** en vult scores in
3. Standings worden automatisch berekend
4. Top 2 van elke groep plaatst zich voor de knockout

### Fase 4: Knockout (augustus)
1. Als alle groepswedstrijden gespeeld zijn: klik **START KNOCKOUT**
2. Bracket wordt automatisch gegenereerd en gezaaid op basis van groepsresultaten
3. Winnaars stoten automatisch door naar de volgende ronde

### Fase 5: Finale (eerste weekend september)
1. Speel de finale
2. Voer het resultaat in
3. De winnaar wordt gekroond tot **KING PONG** 👑

## 🎨 De 16 Karakters

Donkey Kong, Diddy Kong, Jumpman, Pauline, Cranky Kong, Dixie Kong, Funky Kong, Lanky Kong, Tiny Kong, Chunky Kong, King K. Rool, Rambi, Enguarde, Squawks, Expresso, Winky.

Elk karakter kan maar door één speler gekozen worden.

## 🛠️ Tech Stack

- **Backend:** Node.js + Express
- **Database:** SQLite (`better-sqlite3`) — zero-config, één bestand
- **Frontend:** Vanilla HTML/CSS/JS — geen build-step nodig
- **Fonts:** Press Start 2P, Bungee, VT323, Space Mono

## 📁 Project structuur

```
king-pong/
├── src/
│   ├── server.js          # Express server + API routes
│   ├── tournament.js      # Schema/standings logica
│   └── db/index.js        # SQLite setup
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── .github/workflows/ci.yml
├── Dockerfile
├── package.json
└── README.md
```

## 🔒 Admin-wachtwoord aanpassen

Zet de env var vóór eerste start:
```bash
ADMIN_PASSWORD=mijnsupergeheim npm start
```

Of bewerk `data/kingpong.db` direct (niet aanbevolen).

## 📄 Licentie

MIT — doe ermee wat je wilt. Veel plezier deze zomer! 🏓🌞

---

*Made with coconuts 🥥 and bananas 🍌*
