# AcesMaster CRM — Implementation Status

Snapshot of what has shipped across the three services. See per-feature guides
listed at the bottom for deeper detail.

## Core Infrastructure
- Backend API: Express + TypeScript + Mongoose (port 8000)
- Frontend: React + TypeScript + Vite + Tailwind (port 3000, light-only theme)
- Agent: FastAPI + Python (port 9000), fetches Meta data every 5 minutes
- JWT auth with access + refresh rotation, role-based access (USER, ADMIN)
- Multi-tenant isolation via `crm_account_id` on every query
- Agent heartbeat + status reporting (ONLINE / OFFLINE / DEGRADED)

## Meta Marketing API Integration
- Server-side auth with `appsecret_proof` (HMAC-SHA256) on every request
- Campaign, ad set, ad fetch + hierarchical storage
- Real-time sync loop on the agent, plus on-demand resync via `/api/sync`
- Ad set status changes (Pause / Activate) via Meta with audit trail
- Pixel quality + event-match-quality reporting
- Ad comment ingestion (used by sentiment analysis)
- Cross-posted Reels recovery via authenticated preview-iframe extraction
  with `video_id` matching (used by Clone Winner)

## Breakdown Analytics (Layer 3)
- `/meta/breakdowns/age-gender/` — demographic split with computed metrics
- `/meta/breakdowns/platform/` — Facebook vs Instagram vs Audience Network
- `/meta/breakdowns/daily/` — daily series used by ActionCenter sparklines
- `/meta/breakdowns/hourly/` — dayparting signal for the rule engine
- `/meta/time-comparison/` — period-over-period delta for any metric
- `/meta/pixel-quality` — event-match-quality + signal completeness
- `agent/app/db_sync.py` — MongoDB sync layer for breakdown data

## Optimization System (deterministic, no LLM)
Three analyzers in `backend/src/utils/optimizationModules.ts`:
- **BleedingBudgetDetector** — zero-conversion spend, CPA outliers, learning-phase traps
- **CreativeFatigueDetector** — high frequency + declining CTR, weak hook rate, hold-rate issues
- **ScalingOpportunitiesDetector** — budget-restricted winners, dayparting, platform arbitrage, lookalike expansion

Each returns `OptimizationRecommendation` records with `priority`
(CRITICAL / HIGH / MEDIUM / LOW / OPPORTUNITY), `detected_value`,
`benchmark_value`, `estimated_savings`, `estimated_revenue_increase`,
`confidence` (0–100), and `module`.

Routes:
- `POST /api/campaign-insights/health` — full health analysis
- `POST /api/campaign-insights/quick-wins` — top 5 actionable items
- `POST /api/ad-set-rules/analyze` — combined analysis + AI commentary
- `POST /api/optimization-insights` — module-scoped runs

## Computed Metrics
`backend/src/utils/computedMetrics.ts` derives metrics Meta does not return:
Thumbstop Ratio, Hold Rate, Click-to-Landing Rate, Checkout Rate,
Conversion Rate (denominator: `inline_link_clicks`, not raw `clicks`),
CPA, ROAS, Engagement Rate.

Conversion priority: `purchase` → `omni_purchase` → `lead` → `offsite_conversion`.

## Rule Engine
`backend/src/utils/ruleExecutor.ts` evaluates user-defined automation rules:
- Comparison, regex, date/time, statistical (above_average, percentile),
  and trend operators
- PAUSE / ACTIVATE actions executed against Meta with confirmation gate
- Manual and scheduled execution
- Rule preview / dry-run before commit
- History + audit log per rule run

## AI Features
`backend/src/utils/ai.ts`:
- **AI Rule Chatbot** — OpenAI translates natural-language intent into a
  structured rule definition; the rule engine remains deterministic
- **Creative Analysis** — per-creative AI commentary surfaced in
  `CreativeAnalysisPanel.tsx`
- **AI Chat** (`backend/src/routes/ai-chat.ts`) — conversational layer over
  the optimization recommendations; rendered in `AIChatPanel.tsx`

AI is **not** used for budget or pause/activate decisions.

## Clone Winner (two-step AI pipeline)
- **Step 1** — Gemini 2.5 Flash watches a winning video ad and returns
  structured analysis (transcript, storyboard, hook breakdown, marketing
  psychology, format characteristics)
- **Step 2** — Claude Sonnet generates 5 new video concepts using the
  analysis as a blueprint
- Gemini analysis stored permanently per `ad_id`; concepts cached per
  `(ad_id, date_range)` for 30 days
- Demo-mode fallback for when keys are unavailable; demo results are
  **not** persisted to avoid poisoning the cache
- Recovers gated MP4 source URLs (cross-posted Reels) via the agent's
  preview-iframe extractor
- Routes: backend `POST /api/clone-winner`; agent
  `POST /meta/creatives/clone-analyze` and `/clone-analyze-local`
- UI: `frontend/src/components/CloneWinnerPanel.tsx`
- See [CLONE_WINNER_GUIDE.md](CLONE_WINNER_GUIDE.md) and `.claude/clone-winner.md`

## Sentiment Analysis
`backend/src/utils/sentimentAnalysis.ts` runs keyword-cluster matching
(not ML) across curated negative categories — scam, pricing, quality,
service, delivery. Returns per-ad sentiment scores from −100 to +100.

## Frontend

### Dual-mode shell
Two persisted UI modes via `LayoutModeContext` (localStorage,
cross-tab synced):
- **Simple mode** — compact 72px sidebar, dashboard-style pages for
  end users; lives at `/today`, `/your-ads`, `/make-more`, `/creatives`
- **Complex mode** — original dense Layout with grouped sidebar and
  the full page set for power users

Path-based auto-switch: legacy routes always render in the complex shell
even when the user prefers simple. See
[DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md).

### Pages
Complex shell: `ActionCenter`, `Performance`, `Campaigns`, `AdSets`,
`Ads`, `Audiences`, `Agents`, `AgentDetails`, `Users`, `PixelEvents`,
`Dashboard`, `TopCreatives`.

Simple shell (`frontend/src/pages/simple/`): `SimpleToday`,
`SimpleYourAds`, `SimpleMakeMore`, `SimpleTopCreatives`.

### ActionCenter (complex-mode dashboard)
Five sections, all data-driven:
1. **Your Numbers** — True Profit, ROAS, CPA, CTR, Pacing with real
   sparklines from the daily breakdown API
2. **Account Status** — six health cards derived from campaign + pixel
   state (learning phase count, policy status, pixel health)
3. **Funnel + Creatives** — drop-off funnel from campaign actions, top
   ads with ROAS / hook rate / fatigue status
4. **Actions Needed** — expandable action cards from optimization
   recommendations with severity + action options
5. **Audiences & Data Quality** — ad set audiences with ROAS,
   age/gender breakdown, pixel event quality

Creative status: **Strong** (ROAS > 2.5×, freq < 3), **New** (< 3 days),
**Fading** (freq > 3), **Kill it** (ROAS < 1.5×, freq > 4).

### Shared contexts
- `AgentContext` — selected agent across topbar and pages
- `DateRangeContext` — `today | yesterday | last_7d | last_30d | this_month`
- `LayoutModeContext` — simple / complex preference

### Topbar + AI Chat
Frosted-glass topbar with date-range pills (center), sync status + user
pill (right). `AIChatPanel.tsx` slides in from the right (380px) with
suggested prompts and streamed responses sourced from the optimization
analysis API.

### Theme
Light-only. Fonts: DM Sans (body), Syne (display). Colors: `bg`
(#F7F7F5), `text-primary` (#1A1A18), `critical` (#D63030), `warning`
(#C47B00), `scale` (#1A7A4A), `info` (#1A5FA0), `accent` (#3B5BDB).

## System Architecture

```
┌───────────────┐       ┌──────────────┐       ┌──────────────┐
│   Frontend    │◄─────►│   Backend    │◄─────►│    Agent     │
│  React+Vite   │  /api │   Express    │ /meta │   FastAPI    │
└───────────────┘       └──────┬───────┘       └──────┬───────┘
                               │                       │
                               ▼                       ▼
                       ┌──────────────┐       ┌──────────────┐
                       │   MongoDB    │       │   Meta API   │
                       └──────────────┘       └──────────────┘
                               │
                ┌──────────────┼──────────────┐
                ▼              ▼              ▼
           ┌─────────┐    ┌─────────┐    ┌──────────┐
           │ OpenAI  │    │ Claude  │    │  Gemini  │
           │ (rules, │    │(concept │    │  (video  │
           │  chat)  │    │  gen)   │    │ analysis)│
           └─────────┘    └─────────┘    └──────────┘
```

## Documentation Index

- [AI_RULE_SYSTEM.md](AI_RULE_SYSTEM.md) — natural-language → structured rule pipeline
- [CAMPAIGN_OPTIMIZATION_GUIDE.md](CAMPAIGN_OPTIMIZATION_GUIDE.md) — conversion-rate optimization strategies
- [CONVERSION_RATE_OPTIMIZATION_UPDATE.md](CONVERSION_RATE_OPTIMIZATION_UPDATE.md) — CRO refactor notes
- [CLONE_WINNER_GUIDE.md](CLONE_WINNER_GUIDE.md) — Gemini → Claude creative cloning pipeline
- [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md) — simple vs complex shell, persistence, routing
- [MIGRATION_GUIDE.md](MIGRATION_GUIDE.md) — initial setup across all three services
- [MODULE_IMPLEMENTATION_GUIDE.md](MODULE_IMPLEMENTATION_GUIDE.md) — optimization module internals
- [OPTIMIZATION_RESEARCH_SUMMARY.md](OPTIMIZATION_RESEARCH_SUMMARY.md) — research backing the analyzers
- [QUICK_START_OPTIMIZATION.md](QUICK_START_OPTIMIZATION.md) — first-run optimization walkthrough
- [UNIFIED_DASHBOARD_GUIDE.md](UNIFIED_DASHBOARD_GUIDE.md) — current dashboard architecture
- [UNIVERSAL_DASHBOARD_PLAN.md](UNIVERSAL_DASHBOARD_PLAN.md) — **planned** third shell for multi-account orchestration + per-account agent VPS isolation
- [IMPLEMENTATION_COMPLETE.md](IMPLEMENTATION_COMPLETE.md) — feature-level acceptance notes
