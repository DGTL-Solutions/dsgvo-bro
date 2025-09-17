# DSGVO Bro 🤝

**GDPR-compliant text redaction tool with ChatGPT integration**

> ⚠️ **Disclaimer**: This tool is intended for **local use only**. PII detection and masking are not 100% guaranteed. Always review results carefully before using in production or sharing sensitive data. This software is provided "as-is" without warranty.

Automatically detects and masks personal data (PII) in texts while maintaining referential integrity through deterministic placeholders. Features a modern web interface and powerful ChatGPT integration for generating professional GDPR legal requests.

## ✨ Features

- **Automatic PII Detection** - Names, emails, addresses, phone numbers
- **Deterministic Masking** - Same data → same placeholders
- **Session Management** - SQLite-based mapping storage
- **ChatGPT Integration** - Generate professional GDPR legal documents
- **Multi-language** - German/English support via spaCy + Presidio
- **Modern Web UI** - Responsive design with real-time editing

## 🚀 Quick Start

```bash
# Install dependencies
pip install -r requirements.txt
python -m spacy download de_core_news_sm en_core_web_sm

# Set required environment variable
echo "HMAC_SECRET=your-secret-key" > .env

# Start server
python -m uvicorn main:app --reload
```

**Access**: http://localhost:8000 (main) | http://localhost:8000/chatgpt (legal docs)

## 💡 Usage

### Basic Text Redaction
1. Enter text with personal data
2. Click "Text Maskieren" - PII automatically replaced with placeholders
3. Edit masked text if needed
4. Use "Text Entmaskieren" to restore original data

### ChatGPT Legal Document Generation
1. Enter OpenAI API key
2. Select "DSGVO VOLLSTÄNDIGE ANFRAGE" template
3. Paste original communication (email, letter, etc.)
4. Click "Text Maskieren" → "An ChatGPT senden"
5. Get professional GDPR request with automatic deadline calculation

## 🔧 API

```bash
# Mask text
POST /mask
{"text": "Max Mustermann lives in Berlin", "language": "de"}

# Unmask text
POST /unmask
{"masked_text": "[PERSON_abc123] lives in [LOCATION_def456]", "session_id": "..."}

# ChatGPT proxy (for legal document generation)
POST /api/chatgpt-proxy
{"api_key": "sk-...", "prompt": "...", "session_id": "..."}
```

## 🛡️ Security

- **HMAC-based placeholders** - Deterministic but unpredictable
- **Session isolation** - Each user gets isolated mappings
- **No PII logging** - Original data never written to logs
- **Auto-cleanup** - Sessions expire after 24 hours
- **ChatGPT safety** - Only masked data sent to external APIs

## 📁 Architecture

```
main.py          # FastAPI app + core redaction logic
database.py      # SQLite session/mapping management
templates/       # Jinja2 HTML interfaces
├── index.html   # Main redaction interface
└── chatgpt.html # Legal document generation
static/          # Frontend JavaScript
├── app.js       # Main interface logic
└── chatgpt.js   # ChatGPT workflow + GDPR templates
```

## ⚙️ Configuration

Environment variables in `.env`:

```bash
HMAC_SECRET=your-secret-key    # Required for deterministic hashes
PRESIDIO_LANG=de              # Default language (de/en)
MAX_TEXT_LEN=200000           # Maximum text length
ALLOW_ORIGINALS=false         # Include originals in API responses
```

## 📝 License

MIT