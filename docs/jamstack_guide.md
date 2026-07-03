# ONDEBOLA: Decoupled Jamstack Architecture Guide

This document explains the decoupled Jamstack architecture implemented for ONDEBOLA. 

Rather than running a dynamic FastAPI web server on a platform like Render (which goes to sleep on the free tier and loses its in-memory cache), we use a scheduled **GitHub Actions workflow** to scrape match guides, export the aggregate list to a static `matches.json` file, and deploy the entire application statically to **GitHub Pages**.

---

## 🏗️ Architecture Overview

```mermaid
graph TD
    Cron[Cron Schedule / Manual trigger] --> GHA[GitHub Actions Runner]
    GHA --> Python[python backend/scrape_and_export.py]
    Python --> EPG[Scrape XMLTV EPG]
    Python --> YT[Scrape YouTube Streams]
    EPG & YT --> Agg[Normalize & Deduplicate]
    Agg --> JSON[frontend/public/matches.json]
    JSON --> Build[Vite Production Build]
    Build --> Pages[Deploy to GitHub Pages]
    
    User[User browser] --> CDN[GitHub Pages CDN]
    CDN --> Load[Load React App & matches.json]
    Load --> Filter[Client-Side Filtering / Fast UX]
```

### 1. The Data Pipeline (GitHub Actions)
* A cron trigger fires the workflow every **4 hours** (or you can trigger it manually).
* A GitHub Actions runner checks out your code and runs `backend/scrape_and_export.py`.
* The Python script queries all external EPG guides and YouTube APIs, normalizes team names/times, removes duplicates, and compiles a comprehensive schedule file into `frontend/public/matches.json`.
* The runner builds the React app (`vite build`) and deploys the static files (`frontend/dist/`) to GitHub Pages.

### 2. The Frontend (Client-Side Rendering)
* The entire app is static: index.html, JS bundles, and `matches.json`.
* When a user visits the website, the files load instantly (0ms cold start) from the GitHub Pages CDN.
* The React hook `useMatches` fetches `matches.json` from the root.
* All channel/competition filters and search queries are performed **locally in the browser** (client-side) using React state. This makes transitions instantaneous with zero network lag.

---

## 🔑 GitHub Secrets Configuration

To run the YouTube scraper, you must add your API credentials as secrets in your repository settings:

1. In your GitHub repository, navigate to **Settings** ➔ **Secrets and variables** ➔ **Actions**.
2. Click **New repository secret**.
3. Create the following secret:
   * **Name:** `YOUTUBE_API_KEY`
   * **Value:** *Your Google Cloud Console YouTube Data API Key*
4. Create another secret (if not already default):
   * **Name:** `LIVEMODE_CHANNEL_ID`
   * **Value:** `UCrYhacSar0c5Oq_Qdl3SH-g` *(LivemodeTV Channel ID)*

*Note: If no key is set, the YouTube scraper is gracefully skipped, and the app will still scrape the XMLTV EPG guides.*

---

## 💻 Local Development Flow

Local development remains **identical** and fully dynamic, so you don't have to wait for GitHub Actions while coding.

### 1. Start the Backend API
```bash
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
This runs the FastAPI server locally on port `8000`.

### 2. Start the Frontend
```bash
cd frontend
npm run dev
```
In local development mode (`npm run dev`):
* The React hook detects that you are not in production (`import.meta.env.PROD === false`).
* It routes requests to the local FastAPI dev backend at `http://localhost:8000/api/matches`.
* The **Update** button is visible in the navbar, allowing you to trigger a manual scrape cycle (`POST /api/scrape`) directly on your local FastAPI instance.

---

## 🚀 How to Enable GitHub Pages

Once your code is pushed to GitHub, follow these steps to enable hosting:

1. In your GitHub repository, navigate to **Settings** ➔ **Pages**.
2. Under **Build and deployment** ➔ **Source**, select **GitHub Actions** from the dropdown (instead of "Deploy from a branch").
3. Once selected, your repository is fully configured!
4. The next time the scheduled action runs (or when you push to `main`), the pipeline will execute and automatically deploy your site.

You can check the progress of the run in the **Actions** tab of your repository. When finished, a URL to your live site will be displayed in the run summary (e.g. `https://yourusername.github.io/ONDEBOLA/`).
