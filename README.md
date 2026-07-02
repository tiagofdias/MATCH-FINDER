# ⚽ ONDEBOLA (MATCH FINDER)

ONDEBOLA is a premium Portuguese Football Broadcast Aggregator web application. It combines television guide data (EPG) from major Portuguese sports networks with live YouTube streaming schedules to provide a clean, real-time interface indicating exactly where and when football (and other sports) matches are broadcasting.

---

## 🚀 Tech Stack

### Backend
* **FastAPI**: High-performance Python web framework.
* **Uvicorn**: Asynchronous ASGI server.
* **APScheduler**: Periodic task scheduler executing EPG scrape cycles.
* **Integrations**: FIFA Tournament Calendars and API-Football.

### Frontend
* **Vite + React**: Quick and modern JavaScript bundler and rendering library.
* **Vanilla CSS**: Clean, premium design system leveraging HSL tailored colors, sleek dark modes, responsive sidebars, and smooth micro-animations.

---

## 📁 Project Structure

```
ONDEBOLA/
├── backend/
│   ├── app/
│   │   ├── config.py       # Configuration settings and env loading
│   │   ├── filtering.py    # Two-pass keyword filters (live vs replay)
│   │   ├── main.py         # App initialization & lifespan startup
│   │   ├── models.py       # In-memory Match models & cache datastore
│   │   ├── normalizer.py   # Team/Competition alias mapping and API enrichment
│   │   ├── router.py       # JSON API endpoints (/matches, /health, /scrape)
│   │   ├── scheduler.py    # Periodic scraper task manager
│   │   └── scrapers/
│   │       ├── base.py     # Scraper base class
│   │       ├── xmltv.py    # EPG parser (RTP, SIC, TVI, Sport TV, DAZN, BTV)
│   │       └── youtube.py  # YouTube LivemodeTV stream scraper
│   ├── requirements.txt
│   └── .env
├── frontend/
│   ├── src/
│   │   ├── components/     # App layouts, scorecards, and filtering components
│   │   ├── hooks/          # useMatches state synchronization hook
│   │   ├── utils/          # Team/Competition translations
│   │   ├── App.jsx
│   │   └── index.css       # Core layout tokens and global CSS styles
│   ├── package.json
│   └── vite.config.js
└── README.md
```

---

## 🛠️ Local Development

### 1. Backend Setup
1. Move to the backend directory:
   ```bash
   cd backend
   ```
2. Activate the virtual environment:
   ```bash
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the FastAPI development server:
   ```bash
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

### 2. Frontend Setup
1. Move to the frontend directory:
   ```bash
   cd ../frontend
   ```
2. Install npm packages:
   ```bash
   npm install
   ```
3. Start the Vite React development server:
   ```bash
   npm run dev
   ```
4. Access the web interface at [http://localhost:5173/](http://localhost:5173/).

---

## ⚡ Key Engines & Architecture

### 1. Intelligent Filtering Engine (`app/filtering.py`)
To isolate actual **live** broadcasts from studio debates, news, highlights, and late-night replays:
* **Exclusion List**: Discards non-matches based on keywords like `RESUMO`, `PRÉ-JOGO`, `ESTÚDIO`, `TALK SHOW`.
* **Live Indicators**: Ensures broadcasts contain explicit live tags (`(Direto)`, `Ao Vivo`) in generalist or sports TV guides.
* **Duration Thresholds**: Discards sports broadcasts shorter than 90 minutes as highlight/recap packages (unless explicitly flagged live).

### 2. Normalization & Deduplication (`app/normalizer.py`)
* **Alias Resolver**: Matches team acronym variants (e.g., `SLB`, `SL Benfica` ➔ `Benfica`).
* **Kickoff Rounding**: Rounds EPG broadcast start times to the nearest 15-minute scheduled kickoff boundary.
* **Channel Merger**: Deduplicates matchups found across different channels and merges them into a single score card showing all broadcasters.
* **Defensive Resolution**: Handles edge cases where external API responses (FIFA and API-Football) contain null objects (`None`) for team listings.

### 3. Fallback Parsing & EPG Resolution
* **EPG Description Scanning**: If the title of an EPG event is generic (e.g., TVI's listing for `Mundial 2026`), the parser automatically falls back to scanning the **description** and **sub-title** text for matchup patterns (e.g., `Argentina X Cabo Verde`) and maps it correctly.
* **Knockout Stage Resolution**: When EPG schedules list generic placeholder stages (e.g., `Oitavos-de-Final 3`), the backend queries the official FIFA match calendar by date/time to dynamically resolve and overlay the qualified teams (e.g. `Brazil vs Norway`).
