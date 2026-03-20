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

- **`meta_client.py`** — Core Meta Marketing API client. All requests include `appsecret_proof` (HMAC-SHA256 of access token with app secret) for server-side auth. Handles campaigns, ad sets, ads, insights, breakdowns (platform/hourly), ad comments, and automated rules.
- **`main.py`** — FastAPI app with `/meta/*` endpoints, heartbeat loop (keeps agent ONLINE in backend), config sync, and scheduled Meta data sync.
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

**AI Integration** (`utils/ai.ts`): OpenAI for generating natural-language insights and powering the AI Rule Chatbot (translates user intent to structured rules). AI is NOT used for budget/optimization decisions.

**Background Tasks** (`tasks/`): Scheduled via `node-cron` for optimization analysis, metric collection, and health checks.

### Frontend Key Concepts

**Routing**: Default route `/` → `/action-center`. Protected routes require JWT in localStorage and are wrapped in `Layout` component. Routes: `/action-center`, `/dashboard`, `/agents`, `/agents/:agentId`, `/users`.

**Layout** (`components/Layout.tsx`): Sidebar (220px) with workspace selector (agent picker), navigation, top bar with AI Assistant button. Page background is `bg-[#f5f6fa]`.

**AgentDetails** (`pages/AgentDetails.tsx`): 6-tab view — Campaigns, Ad Sets, Ads, Campaign Health, Optimization, Rules. The AI Rule Chatbot opens as a right sidebar (`w-96`), and the page content shifts left with `pr-96`.

**Services** (`services/api.ts`): Axios client with JWT auth interceptors. Auto-refreshes access token on 401 responses.

**Theme**: Light-only. No `dark:` classes. Semantic Tailwind tokens in `tailwind.config.js`: `bg-brand` (#399BDB), `bg-brand-light` (#E9F4FB), `bg-brand-dark` (#2A82BF).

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
