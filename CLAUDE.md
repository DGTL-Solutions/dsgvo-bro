# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Setup and Installation
```bash
# Install dependencies
pip install -r requirements.txt

# Download required spaCy language models
python -m spacy download de_core_news_sm  # German
python -m spacy download en_core_web_sm   # English

# Create environment file with required secrets
echo "HMAC_SECRET=your-secret-key-here" > .env
```

### Running the Application
```bash
# Start development server with hot reload
python -m uvicorn main:app --reload

# Start production server
python -m uvicorn main:app --host 0.0.0.0 --port 8000

# Access the application
# Main interface: http://localhost:8000
# ChatGPT integration: http://localhost:8000/chatgpt
# API docs: http://localhost:8000/docs
```

## Architecture Overview

### Core Components

**DSGVO Bro** is a FastAPI-based application for GDPR-compliant text redaction with two main interfaces:

1. **Main Redaction Interface** (`/`) - Standard text masking/unmasking
2. **ChatGPT Integration** (`/chatgpt`) - AI-powered GDPR legal document generation

### Key Architectural Patterns

#### Session-Based Mapping Storage
- Uses SQLite database (`database.py`) with session isolation
- Each session stores PII mappings with 24-hour auto-cleanup
- Deterministic placeholders using HMAC-SHA256 for consistency

#### Two-Layer Security Model
```
Original Text → Presidio Analysis → Masked Text → ChatGPT → Masked Response → Unmasked Result
              ↓                   ↓                        ↓
          SQLite DB           No PII sent            Original data restored
```

#### Presidio Integration
- Microsoft Presidio for PII detection (German/English)
- Custom sanitization functions for placeholder generation
- Overlap resolution for conflicting entity boundaries

### Database Schema

**Sessions Table**: Tracks user sessions with metadata and expiry
**Mappings Table**: Stores placeholder → original mappings per session

Foreign key cascade ensures mapping cleanup when sessions expire.

### Frontend Architecture

#### Dual JavaScript Applications
- `static/app.js` - Main interface session management
- `static/chatgpt.js` - ChatGPT workflow with GDPR prompt templates

#### Key Frontend Features
- Cookie-based session persistence
- Contenteditable masked text for pre-send editing
- Fixed-height scrollable textareas (prevents infinite page growth)
- Responsive design with mobile-first breakpoints

### API Design

#### Core Endpoints
- `POST /mask` - Text redaction with session storage
- `POST /unmask` - Text restoration from session mappings
- `POST /session` - Session management with cookie handling
- `POST /api/chatgpt-proxy` - OpenAI API proxy for legal document generation

#### ChatGPT Integration
The `/chatgpt` interface includes comprehensive GDPR legal templates:
- Combined requests (Art. 15, 16, 17, 21 GDPR)
- Automatic deadline calculation (30 days)
- Professional legal language with enforcement threats

### Configuration

#### Required Environment Variables
- `HMAC_SECRET` - **Required** for deterministic hashing
- `ALLOW_ORIGINALS` - Whether to return original values in responses
- `PRESIDIO_LANG` - Default language (de/en)
- `MAX_TEXT_LEN` - Maximum text length (default: 200000)

#### Security Considerations
- No original data logging
- Session-isolated storage
- Automatic session cleanup
- HMAC-based deterministic placeholders prevent data leakage

### File Structure

```
├── main.py              # FastAPI application and core logic
├── database.py          # SQLite session and mapping management
├── templates/           # Jinja2 HTML templates
│   ├── index.html       # Main redaction interface
│   └── chatgpt.html     # ChatGPT integration interface
├── static/              # Frontend JavaScript and assets
│   ├── app.js           # Main interface logic
│   └── chatgpt.js       # ChatGPT workflow logic
├── requirements.txt     # Python dependencies
└── .env                 # Environment configuration (create manually)
```

## Development Notes

### Presidio Engine Initialization
The application gracefully handles Presidio initialization failures and provides proper error responses when the analyzer is unavailable.

### Session Management
Sessions are automatically created on first use and managed via HTTP cookies. The database handles cleanup through a background asyncio task.

### Frontend State Management
Both interfaces use class-based JavaScript with session persistence and automatic API interaction. The ChatGPT interface includes sophisticated prompt template management with dynamic deadline calculation.

### Responsive Design
All interfaces use CSS Grid with mobile breakpoints at 768px and 1024px. Text inputs have fixed heights with scroll to prevent layout shifts.