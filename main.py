# main.py — FastAPI Redaction API (Pydantic v2, gehärtet)
import os
import hmac
import re
import hashlib
import logging
from typing import List, Optional, Annotated
import asyncio
from datetime import datetime

from fastapi import FastAPI, Body, HTTPException, Request, Cookie, Response
from fastapi.responses import JSONResponse, HTMLResponse
import httpx
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator  # field_validator bleibt für Unmask-Check

from dotenv import load_dotenv
load_dotenv()

from presidio_analyzer import AnalyzerEngine
from presidio_analyzer.nlp_engine import NlpEngineProvider

from database import db


# ========= Logging Init =========
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("redaction-api")

# ========= Konfiguration =========
secret_value = os.environ.get("HMAC_SECRET")
if not secret_value:
    raise RuntimeError("HMAC_SECRET muss gesetzt sein und darf nicht leer sein.")
SECRET = secret_value.encode("utf-8")

ALLOW_ORIGINALS = os.environ.get("ALLOW_ORIGINALS", "false").lower() == "true"
DEFAULT_LANG = os.environ.get("PRESIDIO_LANG", "de")
MAX_TEXT_LEN = int(os.environ.get("MAX_TEXT_LEN", "200000"))
MAX_MAPPING_ITEMS = int(os.environ.get("MAX_MAPPING_ITEMS", "20000"))

PH_PATTERN = r"^\[[A-Z_]+_[0-9a-f]{8}\]$"
PH_RE = re.compile(PH_PATTERN)

# ========= Presidio Engine Init =========
nlp_conf = {
    "nlp_engine_name": "spacy",
    "models": [
        {"lang_code": "en", "model_name": "en_core_web_sm"},
        {"lang_code": "de", "model_name": "de_core_news_sm"},
    ],
}

_analyzer = None
try:
    nlp_engine = NlpEngineProvider(nlp_configuration=nlp_conf).create_engine()
    _analyzer = AnalyzerEngine(nlp_engine=nlp_engine, supported_languages=["en", "de"])
except Exception as e:
    log.exception("AnalyzerEngine-Initialisierung fehlgeschlagen: %s", type(e).__name__)

def analyzer_required():
    if _analyzer is None:
        raise HTTPException(status_code=503, detail="Analyzer nicht verfügbar")
    return _analyzer

# ========= Helpers =========
# FIX 1: korrektes HMAC, kein doppeltes Hashing
def h8(s: str) -> str:
    return hmac.new(SECRET, s.encode(), hashlib.sha256).hexdigest()[:8]

def sanitize_placeholder_tag(tag: str) -> str:
    return tag.replace("_ADDRESS", "").replace("_NUMBER", "")

# ========= Schemas (Pydantic v2) =========
TextType = Annotated[str, Field(min_length=1, max_length=MAX_TEXT_LEN)]

class MappingItem(BaseModel):
    # FIX 2: nur Field(pattern=...) verwenden, Validator entfernt
    placeholder: Annotated[str, Field(pattern=PH_PATTERN)]
    type: Annotated[str, Field(min_length=1, max_length=64)]
    original: Optional[Annotated[str, Field(min_length=1, max_length=2048)]] = None

class MaskRequest(BaseModel):
    text: TextType
    language: Optional[str] = Field(None, description="z. B. 'de' oder 'en'")
    include_types: Optional[List[str]] = Field(None, description="Whitelist der Entity-Typen")
    session_id: Optional[str] = Field(None, description="Session ID für Mapping-Verwaltung")

class MaskResponse(BaseModel):
    masked_text: TextType
    session_id: str
    mapping_count: int = Field(description="Anzahl der gespeicherten Mappings")

class UnmaskRequest(BaseModel):
    masked_text: TextType
    session_id: str = Field(description="Session ID zum Abrufen der Mappings")

class UnmaskResponse(BaseModel):
    text: TextType

class SessionResponse(BaseModel):
    session_id: str
    created: bool = Field(description="Ob eine neue Session erstellt wurde")

class ChatGPTRequest(BaseModel):
    api_key: str = Field(description="OpenAI API Key")
    prompt: str = Field(description="Der Prompt mit maskiertem Text")
    session_id: str = Field(description="Session ID für Mapping-Verwaltung")

class ChatGPTResponse(BaseModel):
    response: str = Field(description="ChatGPT Antwort (noch maskiert)")
    session_id: str

# ========= Core =========
def mask_text(req: MaskRequest, session_id: str) -> MaskResponse:
    analyzer = analyzer_required()
    lang = req.language or DEFAULT_LANG
    try:
        results = analyzer.analyze(text=req.text, language=lang)
    except Exception as e:
        log.exception("Analyzer-Fehler bei analyze(): %s", type(e).__name__)
        raise HTTPException(status_code=502, detail=f"Analyzer fehlgeschlagen: {type(e).__name__}")

    if req.include_types:
        allow = set(req.include_types)
        results = [r for r in results if r.entity_type in allow]

    # Überschneidungen deterministisch filtern
    results = sorted(results, key=lambda r: (r.start, -r.end))
    filtered, last_end = [], -1
    for r in results:
        if r.start >= last_end:
            filtered.append(r)
            last_end = r.end

    out = req.text
    mapping_items = []

    for r in sorted(filtered, key=lambda x: x.start, reverse=True):
        orig = req.text[r.start:r.end]
        tag = sanitize_placeholder_tag(r.entity_type)
        ph = f"[{tag}_{h8(orig)}]"
        out = out[:r.start] + ph + out[r.end:]
        mapping_items.append({
            'placeholder': ph,
            'original': orig,
            'type': r.entity_type
        })

    mapping_items.reverse()

    # Save mappings to database
    if mapping_items:
        db.save_mappings(session_id, mapping_items)

    return MaskResponse(
        masked_text=out,
        session_id=session_id,
        mapping_count=len(mapping_items)
    )

def unmask_text(req: UnmaskRequest) -> UnmaskResponse:
    # Get mappings from database
    mappings = db.get_mappings(req.session_id)

    if not mappings:
        raise HTTPException(status_code=404, detail="Keine Mappings für diese Session gefunden")

    txt = req.masked_text
    # Längere Platzhalter zuerst
    for m in sorted(mappings, key=lambda x: -len(x['placeholder'])):
        txt = txt.replace(m['placeholder'], m['original'])

    return UnmaskResponse(text=txt)

# ========= API =========
app = FastAPI(
    title="DSGVO Bro API",
    version="2.0",
    description=(
        "DSGVO Bro - Dein Kumpel für Datenschutz! 🤝\n\n"
        "Maskiert personenbezogene Daten (PII) DSGVO-konform mit deterministischen Platzhaltern. "
        "Alle Mappings werden sicher in einer SQLite-Datenbank gespeichert. "
        "Session-basierte Verwaltung für einfaches Maskieren und Entmaskieren ohne JSON-Gefummel."
    ),
)

# Static files and templates setup
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

@app.get("/", response_class=HTMLResponse)
async def read_root(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

@app.get("/chatgpt", response_class=HTMLResponse)
async def chatgpt_page(request: Request):
    return templates.TemplateResponse("chatgpt.html", {"request": request})

@app.post("/session", response_model=SessionResponse)
async def get_or_create_session(
    response: Response,
    session_id: Optional[str] = Cookie(None)
):
    """Get existing session or create a new one"""
    if session_id and db.session_exists(session_id):
        return SessionResponse(session_id=session_id, created=False)

    # Create new session
    new_session_id = db.create_session(metadata={
        "created_at": datetime.now().isoformat(),
        "user_agent": "web-ui"
    })

    # Set cookie
    response.set_cookie(
        key="session_id",
        value=new_session_id,
        max_age=86400,  # 24 hours
        httponly=True,
        samesite="lax"
    )

    return SessionResponse(session_id=new_session_id, created=True)

@app.get("/session/{session_id}/stats")
async def get_session_stats(session_id: str):
    """Get statistics for a session"""
    stats = db.get_session_stats(session_id)
    if not stats:
        raise HTTPException(status_code=404, detail="Session nicht gefunden")
    return JSONResponse(content=stats)

@app.delete("/session/{session_id}/mappings")
async def clear_session_mappings(session_id: str):
    """Clear all mappings for a session"""
    if not db.session_exists(session_id):
        raise HTTPException(status_code=404, detail="Session nicht gefunden")
    db.clear_session_mappings(session_id)
    return {"message": "Mappings gelöscht", "session_id": session_id}

@app.post("/mask", response_model=MaskResponse, responses={
    400: {"description": "Ungültiger Input"},
    502: {"description": "Analyzer fehlgeschlagen"},
    503: {"description": "Analyzer nicht verfügbar"},
})
async def mask(
    req: MaskRequest = Body(...),
    session_id: Optional[str] = Cookie(None)
):
    if len(req.text) > MAX_TEXT_LEN:
        raise HTTPException(status_code=400, detail="text überschreitet MAX_TEXT_LEN")

    # Use session from request or cookie, or create new
    sid = req.session_id or session_id
    if not sid or not db.session_exists(sid):
        sid = db.create_session(metadata={
            "created_at": datetime.now().isoformat(),
            "source": "api"
        })

    resp = mask_text(req, sid)
    return JSONResponse(content=resp.model_dump())

@app.post("/unmask", response_model=UnmaskResponse, responses={
    400: {"description": "Ungültiger Input"},
    404: {"description": "Session oder Mappings nicht gefunden"},
})
async def unmask(req: UnmaskRequest = Body(...)):
    if len(req.masked_text) > MAX_TEXT_LEN:
        raise HTTPException(status_code=400, detail="masked_text überschreitet MAX_TEXT_LEN")

    if not db.session_exists(req.session_id):
        raise HTTPException(status_code=404, detail="Session nicht gefunden")

    resp = unmask_text(req)
    return JSONResponse(content=resp.model_dump())

# Startup and cleanup tasks
@app.on_event("startup")
async def startup_event():
    """Initialize database and start cleanup task"""
    log.info("DSGVO Bro ist am Start! 🚀 Database Support aktiv")

    # Schedule periodic cleanup
    async def periodic_cleanup():
        while True:
            await asyncio.sleep(3600)  # Run every hour
            try:
                count = db.cleanup_old_sessions()
                if count > 0:
                    log.info(f"Cleaned up {count} expired sessions")
            except Exception as e:
                log.error(f"Error during cleanup: {e}")

    asyncio.create_task(periodic_cleanup())

@app.post("/api/chatgpt-proxy", response_model=ChatGPTResponse)
async def chatgpt_proxy(req: ChatGPTRequest = Body(...)):
    """
    Proxy endpoint for ChatGPT API calls.
    Sends masked text to ChatGPT and returns the response (still masked).
    """
    if not req.api_key.startswith("sk-"):
        raise HTTPException(status_code=400, detail="Ungültiger API Key")

    if not db.session_exists(req.session_id):
        raise HTTPException(status_code=404, detail="Session nicht gefunden")

    headers = {
        "Authorization": f"Bearer {req.api_key}",
        "Content-Type": "application/json"
    }

    # ChatGPT API request body
    chat_data = {
        "model": "gpt-3.5-turbo",
        "messages": [
            {
                "role": "user",
                "content": req.prompt
            }
        ],
        "temperature": 0.7,
        "max_tokens": 2000
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers=headers,
                json=chat_data
            )

            if response.status_code != 200:
                error_data = response.json()
                raise HTTPException(
                    status_code=response.status_code,
                    detail=f"OpenAI API Fehler: {error_data.get('error', {}).get('message', 'Unbekannter Fehler')}"
                )

            data = response.json()
            chat_response = data['choices'][0]['message']['content']

            return ChatGPTResponse(
                response=chat_response,
                session_id=req.session_id
            )

    except httpx.RequestError as e:
        log.error(f"ChatGPT API request failed: {e}")
        raise HTTPException(status_code=502, detail="Fehler bei der Verbindung zu OpenAI API")
    except Exception as e:
        log.error(f"Unexpected error in ChatGPT proxy: {e}")
        raise HTTPException(status_code=500, detail="Interner Serverfehler")

