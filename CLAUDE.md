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

## Architecture

### Data Flow
```
Meta Ads API → Agent (Python/FastAPI, port 9000) → Backend (Express, port 8000) → MongoDB → Frontend (React, port 3000)
```

The **agent** fetches data from Meta and POSTs it to the backend `/api/ingest` route. The backend stores it and exposes aggregated data to the frontend via REST APIs. The frontend proxies all `/api/*` requests to `http://localhost:8000` (the backend). The backend proxies `/api/meta/*` requests to the agent at `http://localhost:9000`.

### Agent Service (`agent/app/`)

- **`meta_client.py`** — Core Meta Marketing API client. All requests include `appsecret_proof` (HMAC-SHA256 of access token with app secret) for server-side auth.
  - Campaign/AdSet/Ad CRUD and insights
  - `get_insights_with_breakdowns()` — Platform/time breakdowns
  - `get_platform_breakdown()` — Facebook vs Instagram CPA comparison
  - `get_hourly_breakdown()` — Dayparting analysis
  - `get_ad_comments()` — Data for sentiment analysis
  - Automated rules management (`create_automated_rule`, `get_automated_rules`, etc.)
- **`main.py`** — FastAPI app with `/meta/*` endpoints, heartbeat loop, config sync, and Meta data sync (every 5 min)
- **`config/meta_config.json`** — Meta API credentials (app_id, app_secret, access_token, ad_account_id)

### Backend Structure (`backend/src/`)

**Routes** (`routes/`): auth, users, agents, ad-accounts, commands, metrics, ad-set-rules, campaign-insights, optimization-insights, meta (proxy to agent), health

**Key Utilities** (`utils/`):
- `computedMetrics.ts` — Thumbstop Ratio, Hold Rate, Drop-Off Rate, CPA, ROAS, and other derived metrics
- `optimizationModules.ts` — Three modular optimization engines (see Optimization System below)
- `campaignOptimizer.ts` — Campaign-level optimization logic
- `sentimentAnalysis.ts` — Ad comment negative sentiment analysis
- `ruleExecutor.ts` — Automation rules executor (PAUSE/ACTIVATE ad sets)
- `ai.ts` — OpenAI integration for AI-generated insights
- `security.ts` — Security utilities

**Background Tasks** (`tasks/`): Scheduled via `node-cron` for optimization analysis, metric collection, and health checks.

**Models** (`models/`): User, Agent, AdAccount, Campaign, AdSet, Ad, DailyMetric, MetricSnapshot, Command, CommandResult, AdSetRule, CampaignConfig, PasswordReset

### Frontend Structure (`frontend/src/`)

**Pages** (`pages/`):
- `ActionCenter.tsx` — Main landing page (default route `/action-center`), 3-column layout with Action Hub, CircularGauge, IssueCards
- `AgentDetails.tsx` — 6-tab view: Campaigns, Ad Sets, Ads, Campaign Health, Optimization, Rules
- `Agents.tsx` — Agent list and management
- `Dashboard.tsx` — Overview stats
- `Users.tsx` — User management
- `Commands.tsx` — Command history

**Key Components** (`components/`):
- `Layout.tsx` — Sidebar (220px), workspace selector, nav, top bar with AI Assistant button
- `UnifiedOptimizationDashboard.tsx` — Unified optimization analysis UI
- `OptimizationInsightsDashboard.tsx` — Detailed optimization insights
- `CampaignHealthDashboard.tsx` — Campaign performance metrics
- `AIRuleChatbot.tsx` — AI-powered rule creation chatbot (right sidebar, w-96)
- `CampaignRules.tsx` — Rule management UI
- `Login.tsx` — Auth page
- `Logo.tsx` — Brand logo

**Services** (`services/api.ts`): Axios client with JWT auth interceptors and auto-refresh on 401.

**Contexts**: `ThemeContext.tsx` (light-only), `WorkspaceContext.tsx` (agent selection, wraps protected routes)

### Optimization System

Three-module engine in `optimizationModules.ts`:

1. **Bleeding Budget Detector** — Zero-conversion spend, CPA outliers, learning phase traps
2. **Creative Fatigue Detector** — High frequency + declining CTR, weak hook rate, hold rate/drop-off issues
3. **Scaling Opportunities Detector** — Budget-restricted winners, dayparting, platform arbitrage, lookalike expansion

All recommendations follow `OptimizationRecommendation` interface: `priority` (CRITICAL/HIGH/MEDIUM/LOW/OPPORTUNITY), `detected_value`, `benchmark_value`, `estimated_savings`, `estimated_revenue_increase`, `confidence`.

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

Extended guides and implementation docs are in `docs/`:
- `AI_RULE_SYSTEM.md` — AI rule creation system architecture
- `CAMPAIGN_OPTIMIZATION_GUIDE.md` — Conversion rate optimization strategies
- `MODULE_IMPLEMENTATION_GUIDE.md` — Optimization module implementation details
- `OPTIMIZATION_RESEARCH_SUMMARY.md` — Research behind optimization strategies
- `QUICK_START_OPTIMIZATION.md` — Quick start for optimization features
- `UNIFIED_DASHBOARD_GUIDE.md` — Unified dashboard consolidation
- `MIGRATION_GUIDE.md` — Backend migration notes
- `IMPLEMENTATION_STATUS.md` / `IMPLEMENTATION_COMPLETE.md` — Feature completion tracking
- `CONVERSION_RATE_OPTIMIZATION_UPDATE.md` — CRO refocus details
