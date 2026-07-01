# Unified Dashboard — ActionCenter

ActionCenter is the complex-mode landing page (`/action-center`). It is the
single dashboard surface that consolidates account health, optimization
output, creative status, and audience quality. There is no longer a separate
"AI Analysis" tab — the five sections below replace it.

> Simple-mode users land on `/today` (`SimpleToday`) instead. See
> [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md).

## Surface

```
┌───────────────────────────────────────────────────────────────────┐
│  Topbar — date range pills │ sync status │ user pill │ AI button │
├───────────────────────────────────────────────────────────────────┤
│  1. Your Numbers                                                  │
│     True Profit · ROAS · CPA · CTR · Pacing  (with sparklines)    │
├───────────────────────────────────────────────────────────────────┤
│  2. Account Status                                                │
│     6 health cards: learning phase, policy, pixel, …              │
├───────────────────────────────────────────────────────────────────┤
│  3. Funnel + Creatives                                            │
│     Drop-off funnel │ Top ads (ROAS / hook / fatigue)             │
├───────────────────────────────────────────────────────────────────┤
│  4. Actions Needed                                                │
│     Expandable cards from the optimization analyzers              │
├───────────────────────────────────────────────────────────────────┤
│  5. Audiences & Data Quality                                      │
│     Ad set audiences · age/gender breakdown · pixel events        │
└───────────────────────────────────────────────────────────────────┘
                                              ▲
                                              │
                            ┌────────────────────────────┐
                            │  AIChatPanel.tsx (slide-in │
                            │  from right, 380px)        │
                            └────────────────────────────┘
```

Implementation: `frontend/src/pages/ActionCenter.tsx`.

## Section 1 — Your Numbers

Real-time KPIs sourced from the **daily breakdown API** (Layer 3).

| Metric | Source |
|--------|--------|
| True Profit | `revenue − ad_spend − COGS` from campaign data |
| ROAS | `revenue / ad_spend` (rolling window) |
| CPA | `ad_spend / conversions`, conversion priority enforced |
| CTR | `clicks / impressions` |
| Pacing | spend trajectory vs daily budget × days remaining |

Sparklines render the same metric over the selected `DateRangeContext`
window. Pulled via `apiClient.getDailyBreakdown(...)`.

## Section 2 — Account Status

Six health cards derived deterministically from current state:

- **Learning Phase** — count of ad sets still in learning (Meta returns
  `learning_phase` on the ad set)
- **Policy Status** — paused-by-policy / under-review / approved counts
- **Pixel Health** — event-match-quality from `/meta/pixel-quality`
- **Budget Utilization** — pacing per active campaign
- **Audience Saturation** — ad sets with frequency > 3
- **Conversion Coverage** — share of conversions tracked via configured
  conversion priority

Cards are color-coded against the theme palette (`critical`, `warning`,
`scale`, `info`).

## Section 3 — Funnel + Creatives

**Funnel** — built from the campaign `actions` array:
impressions → link clicks → landing page views → add to cart → checkout
initiated → purchase. Each step shows count + step-conversion %.

**Top Creatives** — top N ads by ROAS within the active window, with
status pill per ad:

| Status | Condition |
|--------|-----------|
| Strong | ROAS > 2.5× and frequency < 3 |
| New | ad age < 3 days |
| Fading | frequency > 3 |
| Kill it | ROAS < 1.5× and frequency > 4 |

Each card opens `CloneWinnerPanel` for winning ads — see
[CLONE_WINNER_GUIDE.md](CLONE_WINNER_GUIDE.md).

## Section 4 — Actions Needed

Aggregates `OptimizationRecommendation` records from
`backend/src/utils/optimizationModules.ts` — three deterministic analyzers
(no LLM):

- **BleedingBudgetDetector** — zero-conversion spend, CPA outliers,
  learning-phase traps
- **CreativeFatigueDetector** — high frequency + declining CTR, weak
  hook rate, hold-rate issues
- **ScalingOpportunitiesDetector** — budget-restricted winners,
  dayparting, platform arbitrage, lookalike expansion

Each card expands to show: detected vs benchmark value, estimated
savings or revenue lift, confidence (0–100), and the action options
(pause / activate / adjust budget) which route through the rule engine
with explicit user confirmation.

Endpoints:
- `POST /api/campaign-insights/health`
- `POST /api/campaign-insights/quick-wins`
- `POST /api/optimization-insights`

## Section 5 — Audiences & Data Quality

For each ad set:

- Audience definition summary (location, age range, interests)
- Per-ad-set ROAS and CPA
- Age/gender breakdown chart sourced from
  `/meta/breakdowns/age-gender/`
- Pixel event quality from `/meta/pixel-quality`

## AI Chat Panel

`AIChatPanel.tsx` slides in from the right (380px). It is **not** a
section of ActionCenter — it overlays from anywhere in the complex
shell. Backed by `backend/src/routes/ai-chat.ts`. The conversation
context is seeded with the current agent + date range, and the
recommendations from Section 4 are made available as tool input so the
assistant can reference them.

## Data flow

```
DateRangeContext (today / last_7d / …)
        +
AgentContext  (selected store)
        │
        ▼
   ActionCenter.tsx
        │
        ├─► /api/campaign-insights/health         (Section 2, 4)
        ├─► /api/optimization-insights            (Section 4)
        ├─► /meta/breakdowns/daily/               (Section 1 sparklines)
        ├─► /meta/breakdowns/age-gender/          (Section 5)
        ├─► /meta/pixel-quality                   (Section 2, 5)
        └─► /api/clone-winner                     (Section 3 → CloneWinnerPanel)
```

## Related
- [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md) — simple vs complex shell
- [CLONE_WINNER_GUIDE.md](CLONE_WINNER_GUIDE.md) — creative cloning panel
- [MODULE_IMPLEMENTATION_GUIDE.md](MODULE_IMPLEMENTATION_GUIDE.md) —
  optimization analyzers behind Section 4
- [CAMPAIGN_OPTIMIZATION_GUIDE.md](CAMPAIGN_OPTIMIZATION_GUIDE.md) —
  conversion-rate strategy reference
