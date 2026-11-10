"""
ONDEBOLA — FastAPI Application.

Lean entry point:
- CORS for frontend dev server
- Database init on startup
- APScheduler integration
- Router mounting
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.router import router

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("ondebola")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown logic."""
    # Startup
    logger.info("🟢 ONDEBOLA starting up...")

    # Start scheduler
    try:
        from app.schedule_store import restore
        logger.info("Restored %s persisted fixtures", restore())
        from app.scheduler import start_scheduler, _run_scrape_cycle
        import asyncio
        start_scheduler()
        logger.info("✅ Scheduler started")

        # Run initial scrape in the background so in-memory DB is populated immediately on boot
        if os.environ.get('MATCH_FINDER_SCRAPE_ON_START', '1') != '0':
            asyncio.create_task(_run_scrape_cycle())
        logger.info("🚀 Initial background scrape cycle launched")
    except Exception as e:
        logger.warning(f"⚠️ Scheduler failed to start: {e}")

    yield

    # Shutdown
    logger.info("🔴 ONDEBOLA shutting down...")
    try:
        from app.scheduler import shutdown_scheduler
        shutdown_scheduler()
    except Exception:
        pass


app = FastAPI(
    title="MATCH FINDER",
    description="Portuguese Football Broadcast Aggregator API",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow frontend dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL,
        "http://localhost:5173",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount router
app.include_router(router)
from app.accounts import router as accounts_router
app.include_router(accounts_router)


import os
from fastapi.staticfiles import StaticFiles

frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../frontend/dist"))
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
    logger.info(f"✨ Mounted frontend static files from: {frontend_dist}")
else:
    @app.get("/")
    async def root():
        return {
            "app": "ONDEBOLA",
            "description": "Onde dá a bola hoje?",
            "docs": "/docs",
        }
