
# CRM Meta API Integration & AI-Driven Optimization Platform

## Project Overview

AcesMaster CRM is a Meta Ads management platform that integrates with the Meta Marketing API to manage ad accounts and analyze campaign performance. The platform uses a deterministic rules engine for optimization analysis (no LLM for budget/ad logic) and OpenAI for generating natural-language insights and AI-assisted rule creation. The system is operational across three services: a React frontend, a Node.js/Express backend, and a Python FastAPI agent that interfaces with Meta's Graph API.

## Reference for APIs

When you are going to update or add a new Meta API, you should reference https://developers.facebook.com/docs/ to use the correct Meta API.

## Key Features

- **Meta API Integration**: The agent service interfaces with Meta's Graph API (v22.0) to pull campaigns, ad sets, ads, insights, breakdowns (platform, hourly), and ad comments. All requests include `appsecret_proof` (HMAC-SHA256) for server-side auth.
- **Deterministic Optimization Engine**: Three modular analyzers detect budget waste, creative fatigue, and scaling opportunities using rule-based logic with configurable thresholds.
- **AI-Powered Rule Creation**: An AI chatbot (OpenAI-backed) helps users create automation rules via natural language, but the rules themselves execute deterministically.
- **Sentiment Analysis**: Keyword-based sentiment analysis on ad comments to detect brand reputation risks (not ML-based — uses curated negative/positive keyword clusters).
- **Automation Rules**: A rule executor that can PAUSE/ACTIVATE ad sets based on configurable conditions with rich operators (comparison, statistical, date/time, trend).
- **Clone Winner (AI Creative Cloning)**: Two-step AI pipeline — (1) Google Gemini 2.5 Flash watches the winning video ad and returns structured analysis (transcript, storyboard, hook, marketing psychology), (2) Claude Sonnet uses the analysis + performance data to generate 5 new video concepts with different angles. Analysis is stored permanently per ad; concepts are cached per (ad_id, date_range) for 30 days. See `.claude/clone-winner.md` for full spec.

## Optimization Modules

### 1. Bleeding Budget Detector (Cost Efficiency)

- **Objective**: Detect where ad spend is wasted with zero or poor results.
- **Key Rules**:
    - **Zero-Conversion Spend**: If spend > 2× target CPA with 0 conversions and clicks > 0 → CRITICAL, suggest pausing the ad set.
    - **CPA Outliers**: If ad set CPA > 2× campaign average CPA → HIGH, recommend pausing.
    - **Learning Phase Trap**: If effective status indicates learning phase and daily budget is insufficient → MEDIUM, suggest consolidating ad sets.

### 2. Creative Fatigue & Health

- **Objective**: Monitor ad creative performance and detect fatigue signals.
- **Key Rules**:
    - **Frequency vs CTR**: If frequency > 3.0 and CTR is declining → recommend swapping creative.
    - **Weak Hook Rate**: If thumbstop ratio (video 3-sec watched / impressions) < benchmark → suggest testing a new intro.
    - **Hold Rate / Drop-Off**: If video thruplay rate is low relative to 3-sec views → creative isn't retaining viewers.

### 3. Scaling Opportunities ("Winner's Circle")

- **Objective**: Identify high-performing campaigns constrained by budget or targeting.
- **Key Rules**:
    - **Budget-Restricted Winner**: If ROAS is high and budget utilization > 90% → recommend increasing budget.
    - **Dayparting**: If conversions are significantly higher at specific hours → suggest shifting budget to peak times.
    - **Platform Arbitrage**: If one platform (e.g., Instagram) has significantly lower CPA than another → recommend shifting budget.
    - **Lookalike Expansion**: If a winning ad set could benefit from broader targeting → suggest expansion.

### 4. Sentiment Analysis

- **Objective**: Analyze ad comments for negative sentiment that may harm brand reputation.
- **Implementation**: Keyword-cluster matching against curated categories (scam, pricing, quality, service, delivery, general). Returns per-ad sentiment scores (-100 to 100), negative percentage, theme breakdown, and sample negative comments.
- **Output**: Generates `sentiment_warning` recommendations when negative comment percentage exceeds threshold.

## Data Ingestion & Computed Metrics

### Required Meta API Fields

The agent fetches these fields from Meta's Marketing API insights endpoint:

- **Base metrics**: `spend`, `impressions`, `clicks`, `reach`, `frequency`
- **Click metrics**: `inline_link_clicks` (Link Clicks — used for conversion rate denominator, distinct from Clicks All), `outbound_clicks`, `landing_page_views`
- **Action arrays**: `actions` (contains `purchase`, `omni_purchase`, `lead`, `offsite_conversion`, `link_click`, `video_view`, `video_thruplay`, `initiate_checkout`, `landing_page_view`, `post_save`)
- **Revenue**: `action_values` (contains `purchase`, `omni_purchase` with monetary values)
- **Video metrics**: `video_3_sec_watched_actions`, `video_thruplay_watched_actions`

### Computed Metrics (backend `computedMetrics.ts`)

All computed from raw Meta data — not provided by Meta directly:

| Metric | Formula | Purpose |
|--------|---------|---------|
| **Thumbstop Ratio** (Hook Rate) | `(video_3_sec_watched / impressions) × 100` | Ad hook effectiveness |
| **Hold Rate** | `(video_thruplay / video_3_sec_watched) × 100` | Video engagement/retention |
| **Click-to-Landing Rate** | `(landing_page_views / outbound_clicks) × 100` | Funnel efficiency (click → page load) |
| **Checkout Rate** | `(initiate_checkout / landing_page_views) × 100` | Funnel efficiency (page → checkout) |
| **Conversion Rate** | `(conversions / inline_link_clicks) × 100` | Overall conversion efficiency (uses Link Clicks, not Clicks All) |
| **Landing-to-Conversion Rate** | `(conversions / landing_page_views) × 100` | Page-to-conversion efficiency |
| **CPA** | `spend / conversions` | Cost per acquisition |
| **ROAS** | `revenue / spend` | Return on ad spend |
| **Engagement Rate** | `(engaged_users / reach) × 100` | Audience engagement |

**Conversion priority**: `purchase` → `omni_purchase` → `lead` → `offsite_conversion` (first non-zero wins).

## Optimization Recommendation Interface (API Contract)

All optimization modules return standardized `OptimizationRecommendation` objects:

```typescript
interface OptimizationRecommendation {
  id: string;                          // e.g., "rec_bleeding_zero_123456"
  type: 'budget_waste' | 'creative_alert' | 'scaling_opportunity' | 'cost_efficiency' | 'sentiment_warning' | 'learning_phase' | 'platform_arbitrage' | 'dayparting';
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'OPPORTUNITY';
  related_entity_id: string;           // Meta ad set/ad/campaign ID
  related_entity_name: string;         // Human-readable entity name
  detected_value?: number;             // Current metric value
  benchmark_value?: number;            // Target/benchmark to compare against
  metric_label: string;                // Human-readable metric name
  message: string;                     // Actionable recommendation text
  action_endpoint?: string;            // Optional API endpoint for action
  estimated_savings?: number;          // Estimated cost savings ($)
  estimated_revenue_increase?: number; // Estimated revenue gain ($)
  confidence: number;                  // 0-100 confidence score
  module: string;                      // Source module name
}
```

Example response:

```json
[
  {
    "id": "rec_bleeding_zero_89234",
    "type": "budget_waste",
    "priority": "CRITICAL",
    "related_entity_id": "89234",
    "related_entity_name": "US_Broad_18-65",
    "detected_value": 450.00,
    "benchmark_value": 0,
    "metric_label": "Wasted Spend (Zero Conversions)",
    "message": "Pause this Ad Set immediately. You have wasted $450 with 0 results.",
    "estimated_savings": 450.00,
    "confidence": 95,
    "module": "BleedingBudgetDetector"
  },
  {
    "id": "rec_fatigue_freq_238490234",
    "type": "creative_alert",
    "priority": "HIGH",
    "related_entity_id": "238490234",
    "related_entity_name": "Video_Ad_Variant_A",
    "detected_value": 18.5,
    "benchmark_value": 25.0,
    "metric_label": "Thumbstop Ratio",
    "message": "Your Hook Rate is 18.5%. Industry average is 25%. Change the first 3 seconds.",
    "confidence": 80,
    "module": "CreativeFatigueDetector"
  }
]
```

## Automation Rule System

### Rule Executor

The rule executor (`ruleExecutor.ts`) evaluates user-defined rules against live ad set data and can execute PAUSE/ACTIVATE actions via the Meta API.

**Supported Operators**: Basic comparison (`equals`, `greater_than`, `less_than`, `between`), string matching (`contains`, `regex`, `starts_with`, `ends_with`), date/time (`date_before`, `date_after`, `days_ago_less_than`, `time_of_day_between`), statistical (`above_average`, `below_median`, `above_percentile`, `percent_change_greater`, `trend_increasing`), and null checks.

**Available Fields**: Basic (name, status, budgets, optimization goal), date/time (created/updated/start/end time), performance metrics (spend, impressions, clicks, CPA, CTR, etc.), video metrics, and conversion metrics.

### AI Rule Chatbot

Users can create rules via natural language using the `AIRuleChatbot` component. The chatbot uses OpenAI to parse user intent into structured rule conditions, then validates and saves them through the backend. The rules themselves execute deterministically — AI is only used for the creation/translation step.

## API Routes

### Backend Routes (`/api/*`)

| Route | Purpose |
|-------|---------|
| `POST /api/auth/login`, `/register`, `/refresh` | JWT authentication (access + refresh tokens) |
| `GET/POST /api/users` | User management (ADMIN role required for management) |
| `GET/POST /api/agents` | Agent CRUD and status tracking |
| `GET/POST /api/ad-accounts` | Ad account management |
| `POST /api/ingest` | Data ingestion from agent (metrics endpoint) |
| `GET/POST /api/commands` | Command queue for agent actions |
| `GET /api/campaign-insights/:agentId/:campaignId` | Campaign-level insights and analysis |
| `GET /api/optimization-insights/:agentId/:campaignId` | Modular optimization recommendations |
| `GET/POST /api/ad-set-rules` | Automation rule CRUD |
| `GET /healthz` | Health check |

### Meta Proxy Routes (`/meta/*`)

The backend proxies these to the agent at port 9000:

| Route | Purpose |
|-------|---------|
| `/meta/campaigns` | List campaigns for the ad account |
| `/meta/campaigns/hierarchical` | Campaigns with nested ad sets and ads (supports `date_preset`) |
| `/meta/campaigns/:id/adsets` | Ad sets within a campaign (supports `date_preset`) |
| `/meta/campaigns/:id/ads` | Ads within a campaign |
| `/meta/campaigns/:id/insights` | Campaign insights with breakdowns |
| `/meta/adsets/:id/update` | Update ad set (budget, status, etc.) |
| `/meta/ads/:id/comments` | Fetch ad comments for sentiment analysis |
| `/meta/breakdowns/age-gender/:id` | Age/gender performance breakdown (supports `date_preset`) |
| `/meta/breakdowns/platform/:id` | Platform performance breakdown (supports `date_preset`) |
| `/meta/breakdowns/daily/:id` | Daily performance for sparklines (supports `date_preset`) |
| `/meta/breakdowns/hourly/:id` | Hourly performance for dayparting (supports `date_preset`) |
| `/meta/time-comparison/:id` | Last 7d vs 30d metrics for trend analysis |
| `/meta/pixel-quality` | Pixel health and event quality statistics |
| `/meta/rules` | Automated rules management |

### Agent Endpoints (`/meta/*` on port 9000)

The Python agent exposes Meta API endpoints and runs background tasks:
- **Heartbeat loop**: Periodic ping to backend to maintain ONLINE status
- **Config sync**: Pulls configuration updates from the backend
- **Data sync**: Fetches Meta data every 5 minutes and POSTs to `/api/ingest`
- **Breakdown analytics**: Age/gender, platform, daily, hourly breakdowns via `get_insights_with_breakdowns`
- **Time comparison**: 7d vs 30d trend data via `get_time_comparison_insights`
- **Pixel quality**: AdsPixel health and event stats via Meta Marketing API

While implementing Meta API, you should reference https://developers.facebook.com/docs/ to use the correct APIs with match the style