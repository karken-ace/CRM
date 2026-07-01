# Universal Dashboard & Multi-Agent VPS Plan

> Status: **plan** — not yet implemented. This document is the reference for two
> related changes Chris asked for: a new multi-account "universal" UI shell, and
> per-account agent isolation across separate VPSes so a Meta IP flag on one
> account never takes the CRM down.

## Why we are doing this

Two threads from the leadership chat with Chris / David:

1. **IP-flag isolation.** Today the CRM backend and the Python agent run on the
   same server, sharing one outbound IP. If Meta flags that IP because of one
   account's behavior, the whole CRM app goes with it. The plan is:
   - CRM app on its own server.
   - **Each Meta account runs its own agent on its own VPS** (its own IP).
   - Optionally rotate / proxy IPs to reduce flag risk further.
2. **Multi-account AI.** Meta's built-in AI optimization only works within a
   single ad account. Chris wants AI orchestration **across the whole
   portfolio** — a "needs attention today" queue ranked by money at risk
   across every account the operator manages. The current simple shell is
   per-account; we need a new shell built around the portfolio view.

The prototype that anchors the UI side of this work lives at the repo root:
`aces_universal_dashboard_2.html`.

---

## Part A — Universal UI Shell

### Three shells, not two

We currently have two shells (see [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md)):

- **Simple** — per-account, for end users; `/today`, `/your-ads`, `/make-more`, `/creatives`
- **Complex** — per-account power-user workspace; `/action-center`, `/campaigns`, …

We add a **third** top-level shell:

- **Universal** — portfolio view across many accounts; `/u/today`, `/u/accounts`,
  `/u/rules`, `/u/activity`

The user picks which shell `/` lands in via the same `LayoutModeContext`
mechanism — extended from `'simple' | 'complex'` to
`'simple' | 'complex' | 'universal'`.

### Theme — dark only for the universal shell

The prototype is dark. Decision (per leader): **the universal shell adopts the
prototype's dark palette; complex shell stays light**. Simple shell stays light
for now.

This means CLAUDE.md's "Light-only. No `dark:` classes." rule needs a carve-out:
"Light-only **except the universal shell**, which uses the dark palette
defined in `frontend/src/styles/universal.css`."

Universal palette (from the prototype, codified):

| Token            | Hex      | Use |
|------------------|----------|-----|
| `--bg`           | `#0f1115`| Page background |
| `--panel`        | `#171a21`| Card background |
| `--panel2`       | `#1d212b`| Hover / secondary surfaces |
| `--line`         | `#2a2f3a`| Borders |
| `--txt`          | `#e8ebf0`| Primary text |
| `--muted`        | `#9aa3b2`| Secondary text |
| `--faint`        | `#6b7382`| Tertiary text |
| `--accent`       | `#5b8cff`| Primary accent |
| `--accent2`      | `#3a63d8`| Active nav, primary buttons |
| `--green`        | `#27c093`| Healthy / good ROAS |
| `--amber`        | `#f5b942`| Watch |
| `--red`          | `#ff5d6c`| At risk / kill |

These belong in a dedicated stylesheet or a `data-shell="universal"` scoped
Tailwind theme so they cannot leak into the light shells.

### Routes & file layout

```
frontend/src/
├── contexts/LayoutModeContext.tsx          # extend mode union + add UNIVERSAL_PATHS
├── components/
│   ├── UniversalLayout.tsx                 # NEW: 212px dark sidebar, frosted topbar
│   ├── Layout.tsx                          # unchanged (complex)
│   └── SimpleLayout.tsx                    # unchanged (simple)
├── pages/universal/                        # NEW
│   ├── UniversalToday.tsx                  # /u/today  — cross-account action queue
│   ├── UniversalAccounts.tsx               # /u/accounts — portfolio table
│   ├── UniversalRules.tsx                  # /u/rules — scoped rule builder
│   └── UniversalActivity.tsx               # /u/activity — audit log w/ filters
├── styles/universal.css                    # NEW: dark CSS variables
└── App.tsx                                 # ShellDispatcher: add universal branch
```

`ShellDispatcher` becomes:

```ts
const path = useLocation().pathname;
if (isSimplePath(path))    return <SimpleLayout>{children}</SimpleLayout>;
if (isUniversalPath(path)) return <UniversalLayout>{children}</UniversalLayout>;
return <Layout>{children}</Layout>;
```

`LayoutModeContext` exports `UNIVERSAL_PATHS = ['/u/today', '/u/accounts',
'/u/rules', '/u/activity']`. Same gotcha as today's simple shell: forgetting to
update this list means the page renders but the wrong shell wraps it.

### Four views — what each renders

#### 1. `/u/today` — Action queue across accounts

- 7-column KPI strip at the top (Net profit, Revenue, Results, Cost per result,
  Registrations, Cost per registration, Results ROAS) with period segmented
  control (Today / Yesterday / Last 7 / Last 30).
- Action queue: every row is an `OptimizationRecommendation` re-shaped with
  the account tag in front. Sorted by **money at risk per week**, descending.
- Each card: severity stripe, account chip, unit (Ad / Ad set / Campaign),
  ROAS chip vs that account's target, issue description, € at risk, action
  buttons (Pause / Snooze / Adjust budget / Keep watching / Open in Ads Mgr).
- Filter: account selector in the topbar narrows the queue to one account
  without leaving the shell.

Data wiring: a new backend route `POST /api/portfolio/action-queue` that fans
out the existing `optimizationModules` across **every agent the signed-in user
has access to**, aggregates results, and ranks by estimated $ exposure. See
"Data needs" below.

#### 2. `/u/accounts` — Portfolio table

One row per Meta account (= one Agent record): name, status dot
(green/amber/red), 7-day spend, 7-day revenue, ROAS, ROAS vs target bar,
open-flag count (= number of items the account contributes to the action
queue), drill-in link.

The drill-in link routes into the existing **complex** shell at
`/agents/:agentId` so we don't have to rebuild every per-account detail page.

#### 3. `/u/rules` — Scoped rule builder + safety floors

The one-line builder from the prototype: `On <scope>, if <metric1> <op> <val>
and <metric2> <op> <val> for <N> days, then <action>`.

Scopes (new): **all accounts**, **a specific account**, **a specific campaign**,
**a specific ad set**. Today's `AdSetRule` model is ad-set-scoped only — we add
a `scope_level` + `scope_id` pair so the same rule engine can target any of
those four levels.

Safety floors enforced by the rule engine, surfaced in the UI banner:
- Minimum €150 lifetime spend on the unit before a rule can fire.
- Minimum 4 days of data.
- Attribution window respected.
- Auto-actions **pause only**, never delete.

Modes: every rule starts in **Alert** and graduates to **Auto** once trusted.
The UI segmented control (`Alert | Auto`) maps to a `mode` field on the rule
record.

#### 4. `/u/activity` — Audit feed

Manual + automated actions across the book. Filters: date (Any / Today /
Yesterday / Last 7d), campaign, type (All / Automated / Manual). Grouped by
day with `who` (`You` or `Auto · R<rule_id>`), `what` (action description with
the affected unit bolded), and a tag chip.

Backed by the existing rule-run + manual-action audit log; we add a portfolio
endpoint that streams entries across all the user's agents.

### Data needs — backend additions

| Endpoint | Purpose |
|----------|---------|
| `POST /api/portfolio/kpis` | 7-column KPI strip aggregated across agents |
| `POST /api/portfolio/action-queue` | Ranked recommendations across agents |
| `GET  /api/portfolio/accounts` | Portfolio table rows (status + ROAS vs target) |
| `GET  /api/portfolio/activity` | Audit feed across agents with filters |
| Extensions on `AdSetRule` | `scope_level` (`all`/`account`/`campaign`/`adset`), `scope_id`, `mode` (`alert`/`auto`) |

Every portfolio endpoint must scope to the signed-in user's set of agents
(tenancy below).

### Tenancy — open question, my current assumption

The leader's note ("each ad account should be running with agent on each vps,
so I can't be sure about this problem") suggests the multi-account question is
seen through the **infra lens**, not the data-model lens. My working assumption:

- The CRM has one tenant per operator (the human signed in).
- That tenant owns **N Agent records**.
- Each Agent record points at one Meta ad account **and** one VPS endpoint
  (`base_url`, see Part B).
- The universal shell iterates the signed-in user's agents — no new tenant
  model needed.

If we ever sell to agencies who manage other agencies' accounts, this becomes
a real tenancy question. For now we treat it as "one operator, many agents."

### What's intentionally **not** changing

- The simple shell (`SimpleToday`, etc.) stays. It's still useful for an
  end-client login who only sees one account.
- The complex shell stays. Drill-downs from `/u/accounts` route into it.
- The light theme stays as the app default.

---

## Part B — Multi-Agent VPS Infrastructure

### Current vs target

```
Today                                Target
─────                                ──────
[ one server                     ]   [ CRM app server                  ]
[  - CRM frontend                ]   [  - frontend                     ]
[  - CRM backend                 ]   [  - backend                      ]
[  - agent (port 9000)           ]   [  - MongoDB                      ]
[  - MongoDB                     ]                  │
                                                    │ /meta/*
                                                    ▼
                                     [ agent VPS 1 ]  [ agent VPS 2 ] …
                                     [  Acct A     ]  [  Acct B     ]
                                     [  own IP     ]  [  own IP     ]
                                     [  own token  ]  [  own token  ]
```

Each agent VPS:
- Runs the existing `agent/` FastAPI service unchanged.
- Has its own `agent/config/meta_config.json` with **one** Meta ad account's
  credentials.
- Has its own outbound IP (the whole point).
- Heartbeats to the CRM at `config.crm.baseUrl` exactly like today.

### Data-model change — `Agent.base_url`

`backend/src/models/Agent.ts` currently stores `id`, `user_id`, `name`,
`status`, `last_heartbeat_at`, `allowed_ip`, `token`, `token_hash`. We add:

```ts
base_url: string;   // e.g. "https://agent-bella.aces.internal"
ad_account_id: string;
public_ip?: string; // for monitoring / Meta whitelisting
```

`ad_account_id` is currently implicit (loaded from the agent's local config);
making it explicit on the CRM side lets the portfolio endpoints aggregate
without round-tripping to every agent first.

### Backend proxy refactor — the central change

Every `${config.agent.baseUrl}` call site (≈20 of them across `routes/meta.ts`,
`routes/ad-set-rules.ts`, `routes/optimization-insights.ts`,
`routes/campaign-insights.ts`, `routes/clone-winner.ts`,
`utils/ruleExecutor.ts`) must take the URL **from the Agent record** of
whichever account the request is about.

Plan:

1. Introduce a helper `getAgentForRequest(req)` that resolves an Agent record
   from `req.body.agent_id` / `req.query.agent_id` / inferred from the
   `ad_account_id` on a campaign/ad-set/ad.
2. Introduce `agentClient(agent)` — an Axios instance pre-configured with
   `agent.base_url` as `baseURL` and the agent's auth token. Every Meta-bound
   call becomes `agentClient(agent).post('/meta/…', body)`.
3. Replace every `${config.agent.baseUrl}/meta/…` call site with the helper.
4. Remove `config.agent.baseUrl` from `config/index.ts` once all sites are
   migrated. Leave `AGENT_BASE_URL` env var unset by default in production.

A grep that returns zero hits for `config.agent.baseUrl` is the acceptance
test for this refactor.

### Heartbeat & status

No change to the heartbeat protocol. Each agent posts to the CRM with its
existing token. The CRM updates `Agent.status` and `last_heartbeat_at` per
agent. The universal shell's "Synced N min ago" pill becomes "Synced N min ago
across K/N agents" — a portfolio summary derived from the most-recent
heartbeat per agent.

### Sync scheduler

Today the agent runs its 5-minute Meta sync loop locally. That stays
unchanged — each agent does its own loop for its own account. The backend
doesn't fan out sync work; agents push to `/api/ingest` as they do now.

### Provisioning checklist (per new account)

1. Spin up a VPS (provider TBD by Chris).
2. `git clone` the repo, `agent/` dir only is needed.
3. Write `agent/config/meta_config.json` with the account's Meta creds.
4. Set env: `CRM_BASE_URL`, agent identity, agent token.
5. Run `python run.py` under a process manager (systemd / pm2).
6. Register the agent on the CRM (`POST /api/agents` with `base_url`,
   `ad_account_id`, name).
7. Wait for first heartbeat → status flips to ONLINE → it shows up in
   `/u/accounts`.

We can script steps 2–5 into an Ansible playbook or a one-shot bash bootstrap
once the design settles.

### IP rotation — out of scope for v1

David mentioned rotating IPs / proxies. We treat that as a follow-up: get one
VPS per agent working first, evaluate flag rates over a quarter, then layer
rotation on top if needed. Rotation has its own pitfalls (Meta may flag the
rotation itself as suspicious).

### Secrets handling

- Each agent holds its own Meta long-lived token in `meta_config.json` on
  that VPS only — **the CRM database never stores Meta tokens**.
- The CRM stores the agent's CRM-side bearer token (`token_hash` already
  exists on the model) used to authenticate heartbeats and `/meta/*` proxy
  calls from the CRM back to the agent.
- VPSes should rotate the agent CRM-token quarterly via the existing rotate
  command.

### Operational concerns to flag

- **Network**: agents need outbound to Meta and inbound from the CRM (port
  9000, ideally behind nginx with TLS). The CRM does **not** need to expose
  itself to the agents inbound — agents heartbeat outbound to the CRM.
- **Cost**: N accounts ⇒ N VPSes. Even at €5/mo a piece this matters when
  the book grows past ~50 accounts. Worth talking to Chris about a per-account
  fee model so VPS cost is passed through.
- **Failure isolation**: an OFFLINE agent means that account's data goes
  stale; everything else keeps working. The universal `/u/accounts` view
  must show stale-data warnings per row (e.g. "last sync 2h ago" in red).
- **Monitoring**: the existing heartbeat already covers this, but we should
  surface a one-screen "all agents" health view (could be `/u/accounts` with
  a "Sync status" column added).

---

## Phasing

A reasonable build order — each phase ships independently:

| Phase | Scope | Why now / why first |
|-------|-------|---------------------|
| **0** | Add `base_url` + `ad_account_id` to Agent, default to `config.agent.baseUrl` for back-compat | Unblocks Phase 1 without breaking anything today |
| **1** | Backend proxy refactor: `agentClient(agent)` helper, migrate ≈20 call sites | Required before any second agent can exist |
| **2** | Universal shell skeleton: routes, layout, dark theme, empty pages | Lets us deploy and iterate per-view independently |
| **3** | `/u/accounts` table + portfolio status endpoint | Smallest useful new view; validates multi-agent aggregation |
| **4** | `/u/today` action queue + portfolio KPI strip + action-queue endpoint | The core multi-account value Chris wants |
| **5** | `/u/rules` with scope_level/scope_id on AdSetRule + scoped rule builder | Reuses the rule engine; new UI affordance is the builder |
| **6** | `/u/activity` audit feed | Lowest dependency, can ship any time after Phase 2 |
| **7** | Operational tooling: provisioning playbook, stale-agent warnings, per-agent token rotation command | Bridge to actually running this in production with N>1 agents |

Phase 0 + 1 are the only ones that touch shared backend code. Phases 2–6 are
additive frontend + new endpoints — old shells unaffected.

---

## Open questions for Chris / David

1. **VPS provider** — Hetzner / DigitalOcean / Vultr? Affects the
   provisioning playbook and the per-account cost story.
2. **IP rotation** — is this v1 or v2? Plan above says v2.
3. **Agency tenancy** — do we ever foresee one operator-account owning
   *sub-operators* who only see *their* slice of accounts? If yes, the
   universal endpoints need a membership filter on top of `user_id`.
4. **Rule-engine scope** — confirm we want rules that target an *entire
   account* or *all accounts*, not just ad sets. The prototype shows it; the
   current code is ad-set-only.
5. **Drill-in routing** — when an operator clicks an account in
   `/u/accounts`, does it open the complex shell at `/agents/:id` (my
   assumption) or a new universal-shell per-account view?
6. **`/u/rules` builder behavior on a missing scope target** — if a campaign
   listed in a rule's `scope_id` gets archived in Meta, do we auto-pause the
   rule, alert, or leave it dangling?

---

## Related

- [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md) — current simple/complex shell mechanics; this plan extends that pattern
- [UNIFIED_DASHBOARD_GUIDE.md](UNIFIED_DASHBOARD_GUIDE.md) — ActionCenter (complex landing); informs what `/u/today` borrows
- [MODULE_IMPLEMENTATION_GUIDE.md](MODULE_IMPLEMENTATION_GUIDE.md) — optimization analyzers that feed the action queue
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — current feature inventory
- `aces_universal_dashboard_2.html` (repo root) — visual prototype this plan operationalizes
