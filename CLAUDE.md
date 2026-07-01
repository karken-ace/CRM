# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

AcesMaster CRM is a Meta Ads management platform for campaign optimization and analysis. It is a three-tier monorepo:

- **`frontend/`** — React + TypeScript (Vite, Tailwind CSS)
- **`backend/`** — Node.js Express + TypeScript (MongoDB via Mongoose)
- **`agent/`** — Python FastAPI service that interfaces with the Meta Ads API

## Commands

### Frontend
```bash
cd frontend
npm run dev      # Dev server on port 3000 (proxies API to localhost:8000)
npm run build    # TypeScript compile + Vite build
npm run preview  # Preview production build
```

### Backend
```bash
cd backend
npm run dev      # Development with tsx watch
npm run build    # Compile TypeScript
npm start        # Run compiled output
npm run create-admin  # Create an admin user
```

### Agent (Python)
```bash
cd agent
source .venv/bin/activate
python run.py    # Start FastAPI/Uvicorn on port 9000
```

Note: There are no test suites, linting commands, or CI/CD pipelines configured in any service.

## Architecture

### Data Flow
```
Meta Ads API → Agent (Python/FastAPI, port 9000) → Backend (Express, port 8000) → MongoDB → Frontend (React, port 3000)
```

The **agent** fetches data from Meta every 5 minutes and POSTs it to the backend `/api/ingest` route. The backend stores it in MongoDB and exposes aggregated data to the frontend via REST APIs. The frontend proxies all `/api/*` requests to `http://localhost:8000`. The backend proxies `/meta/*` requests to the agent at `http://localhost:9000`.

### Agent Service (`agent/app/`)

- **`meta_client.py`** — Core Meta Marketing API client. All requests include `appsecret_proof` (HMAC-SHA256 of access token with app secret) for server-side auth. Handles campaigns, ad sets, ads, insights, breakdowns (platform/hourly/daily/age-gender), ad comments, automated rules, and pixel quality stats.
- **`main.py`** — FastAPI app with `/meta/*` endpoints including breakdown analytics (`/meta/breakdowns/age-gender/`, `/meta/breakdowns/platform/`, `/meta/breakdowns/daily/`, `/meta/breakdowns/hourly/`), time comparison (`/meta/time-comparison/`), pixel quality (`/meta/pixel-quality`), heartbeat loop, config sync, and scheduled Meta data sync.
- **`config/meta_config.json`** — Meta API credentials (app_id, app_secret, access_token, ad_account_id).

### Backend Key Concepts

**Computed Metrics** (`utils/computedMetrics.ts`): Metrics not provided by Meta, calculated from raw data: Thumbstop Ratio (hook effectiveness), Hold Rate (video retention), Click-to-Landing Rate, Checkout Rate, Conversion Rate (uses `inline_link_clicks` not `clicks` as denominator), CPA, ROAS, Engagement Rate. Conversion priority: purchase → omni_purchase → lead → offsite_conversion.

**Optimization System** (`utils/optimizationModules.ts`): Three deterministic analyzers (no LLM):
1. **BleedingBudgetDetector** — Zero-conversion spend, CPA outliers, learning phase traps
2. **CreativeFatigueDetector** — High frequency + declining CTR, weak hook rate, hold rate issues
3. **ScalingOpportunitiesDetector** — Budget-restricted winners, dayparting, platform arbitrage, lookalike expansion

All return `OptimizationRecommendation` objects with: `type`, `priority` (CRITICAL/HIGH/MEDIUM/LOW/OPPORTUNITY), `detected_value`, `benchmark_value`, `estimated_savings`, `estimated_revenue_increase`, `confidence` (0-100), `module`.

**Rule Executor** (`utils/ruleExecutor.ts`): Evaluates user-defined automation rules against live ad set data. Supports rich operators (comparison, statistical, date/time, trend detection). Can PAUSE/ACTIVATE ad sets via Meta API.

**Sentiment Analysis** (`utils/sentimentAnalysis.ts`): Keyword-cluster matching (not ML) against curated negative categories (scam, pricing, quality, service, delivery). Returns per-ad sentiment scores (-100 to 100).

**AI Integration** (`utils/ai.ts`): OpenAI for generating natural-language insights, AI Rule Chatbot (translates user intent to structured rules), and creative analysis (per-creative AI insights). AI is NOT used for budget/optimization decisions.

**Clone Winner** (implemented): Two-step AI pipeline for creative cloning. Step 1: Google Gemini 2.5 Flash watches winning video ad → returns structured analysis (transcript, storyboard, hook, marketing psychology). Step 2: Claude Sonnet generates 5 new video concepts using the analysis as a blueprint. Analysis stored permanently per ad_id; concepts cached per (ad_id, date_range) for 30 days. For ads where Meta gates the MP4 source URL (cross-posted Reels), the agent recovers the video via authenticated preview-iframe extraction with video_id matching. Routes: backend `/api/clone-winner`, agent `/meta/creatives/clone-analyze`. Frontend: `CloneWinnerPanel.tsx`. See `.claude/clone-winner.md` for full spec.

**Background Tasks** (`tasks/`): Scheduled via `node-cron` for optimization analysis, metric collection, and health checks.

### Frontend Key Concepts

**Routing**: Default route `/` → `/action-center`. Protected routes require JWT in localStorage and are wrapped in `Layout` component. Routes: `/action-center`, `/performance`, `/campaigns`, `/ad-sets`, `/ads`, `/audiences`, `/agents`, `/agents/:agentId`, `/users`, `/pixel-events`, `/dashboard`.

**Shared Contexts**:
- `AgentContext` (`contexts/AgentContext.tsx`): Shared agent selection state. Provides `agents`, `selectedAgent`, `setSelectedAgent`. Used by Layout (store tag) and ActionCenter (data fetching).
- `DateRangeContext` (`contexts/DateRangeContext.tsx`): Shared date range state. Provides `datePreset` (`today | yesterday | last_7d | last_30d | this_month`). Used by topbar (selector pills) and ActionCenter (API calls).

**Layout** (`components/Layout.tsx`): White sidebar (220px) with grouped navigation (Overview, Campaigns, Creative, System), emoji icons, "Store" tag showing agent name + live status, "Ask AI" button at bottom. Frosted glass topbar with date range selector pills (center), sync status + user pill (right). AI Chat Panel toggle.

**AIChatPanel** (`components/AIChatPanel.tsx`): Slide-in panel (380px, right side) with suggested prompts, message bubbles, typing indicator, and AI responses from optimization analysis API.

**ActionCenter** (`pages/ActionCenter.tsx`): Main dashboard with 5 dynamic sections:
1. **Your Numbers** — True Profit, ROAS, CPA, CTR, Pacing with real sparklines from daily breakdown API
2. **Account Status** — 6 health cards derived from campaign/pixel data (learning phase count, policy status, pixel health)
3. **Funnel + Creatives** — Drop-off funnel from campaign actions data, top ads with ROAS/hook rate/fatigue status
4. **Actions Needed** — Expandable action cards from optimization recommendations with severity levels and action options
5. **Audiences & Data Quality** — Ad set audiences with ROAS, age/gender breakdown, pixel event quality

**Creative Status Logic**: Strong (ROAS > 2.5×, freq < 3), New (< 3 days), Fading (freq > 3), Kill it (ROAS < 1.5×, freq > 4).

**AgentDetails** (`pages/AgentDetails.tsx`): 6-tab view — Campaigns, Ad Sets, Ads, Campaign Health, Optimization, Rules. The AI Rule Chatbot opens as a right sidebar (`w-96`), and the page content shifts left with `pr-96`.

**Services** (`services/api.ts`): Axios client with JWT auth interceptors. Auto-refreshes access token on 401 responses. Includes breakdown analytics methods (`getAgeGenderBreakdown`, `getDailyBreakdown`, `getPlatformBreakdown`, `getTimeComparison`, `getPixelQuality`).

**Theme**: Light-only. No `dark:` classes. Fonts: DM Sans (body), Syne (display). Colors: `bg` (#F7F7F5), `text-primary` (#1A1A18), `critical` (#D63030), `warning` (#C47B00), `scale` (#1A7A4A), `info` (#1A5FA0), `accent` (#3B5BDB).

### Authentication

JWT-based with access + refresh tokens stored in localStorage. Backend middleware (`middleware/auth.ts`) handles role-based access control (USER, ADMIN). Auth and general requests are rate-limited separately.

### Configuration

Backend config loaded from `backend/src/config/index.ts` via environment variables: MongoDB URI, JWT secret, SMTP settings, CORS origin, agent base URL, OpenAI API key.

Agent config loaded from `agent/config/meta_config.json`: Meta app credentials, CRM base URL, agent identity.

---

## Core Principles

- Multi-tenant safe: every query scoped to crm_account_id
- Deterministic rules engine (no LLM for budget logic)
- Idempotent sync jobs
- Strict audit logging for destructive actions
- No prompt injection from ad comments or creative names
- Never hardcode tokens
- Never mix tenants
- Never execute ad actions without explicit user confirmation
- Handle Meta API rate limits with retry & backoff
- Do not hallucinate metrics

## Documentation

Extended guides and implementation docs are in `docs/`. Key files:
- `AI_RULE_SYSTEM.md` — AI rule creation system architecture
- `CAMPAIGN_OPTIMIZATION_GUIDE.md` — Conversion rate optimization strategies
- `MODULE_IMPLEMENTATION_GUIDE.md` — Optimization module implementation details
