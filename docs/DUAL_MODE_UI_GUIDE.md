# Dual-Mode UI — Simple vs Complex Shells

The frontend renders in two distinct shells that share state but have
different chrome and page sets. Users pick a preference; the route table
picks the actual shell.

## Why two shells

- **Simple** is for end users (a brand owner / operator) who want at-a-glance
  numbers and one-click answers. Dashboard pacing, compact sidebar, no
  inline editing.
- **Complex** is the power-user workspace: every campaign / ad set / ad
  listed and editable, optimization analyzers exposed, rule engine
  surfaced.

Both shells read the same data — they differ in density and editability,
not in source of truth.

## Files

```
frontend/src/
├── contexts/LayoutModeContext.tsx     # mode + SIMPLE_PATHS + isSimplePath
├── components/
│   ├── Layout.tsx                     # complex shell (220px sidebar)
│   ├── SimpleLayout.tsx               # simple shell (72px sidebar)
│   └── LayoutModeToggle.tsx           # toggle button (light/dark variants)
├── pages/                             # complex-mode pages
│   ├── ActionCenter.tsx               #   default landing in complex mode
│   ├── AgentDetails.tsx, Campaigns.tsx, …
│   └── simple/                        # simple-mode pages
│       ├── SimpleToday.tsx            #     default landing in simple mode
│       ├── SimpleYourAds.tsx
│       ├── SimpleMakeMore.tsx
│       ├── SimpleTopCreatives.tsx
│       └── helpers.ts
└── App.tsx                            # ShellDispatcher + HomeRedirect
```

## Mode persistence — `LayoutModeContext`

```ts
type LayoutMode = 'simple' | 'complex';

const STORAGE_KEY = 'aces-layout-mode';

export const SIMPLE_PATHS = [
  '/today', '/your-ads', '/make-more', '/creatives',
] as const;
```

- Default: `'simple'` (first-time visitors land in the simple shell)
- Persisted to `localStorage` under `aces-layout-mode`
- Cross-tab synced via the `storage` event — toggling in one tab updates
  the others without a refresh
- Provider mounted **inside** the Router so route-aware components can
  read it

## Shell selection rules — `ShellDispatcher`

The dispatcher is route-driven, not preference-driven:

| Route | Shell rendered |
|-------|----------------|
| `/today`, `/your-ads`, `/make-more`, `/creatives` | Always **Simple** |
| Everything else (`/action-center`, `/campaigns`, `/ad-sets`, `/ads`, …) | Always **Complex** |
| `/` | Redirects to `/today` (simple) or `/action-center` (complex) per preference |

This means the persisted preference only controls **where `/` lands**.
A user in simple mode who navigates to `/campaigns` gets the complex
shell automatically — those routes have no simple equivalent.

```tsx
const ShellDispatcher = ({ children }) => {
  const useSimple = isSimplePath(useLocation().pathname);
  return useSimple
    ? <SimpleLayout>{children}</SimpleLayout>
    : <Layout>{children}</Layout>;
};
```

## Pages

### Simple shell (`frontend/src/pages/simple/`)
- **SimpleToday** (`/today`) — top-line numbers + the day's top action
- **SimpleYourAds** (`/your-ads`) — ad list with status pills and ROAS
- **SimpleMakeMore** (`/make-more`) — scaling opportunities surfaced from
  ScalingOpportunitiesDetector
- **SimpleTopCreatives** (`/creatives`) — winning creatives with Clone
  Winner entry point

### Complex shell (`frontend/src/pages/`)
- **ActionCenter** (`/action-center`) — five-section dashboard, default
  landing
- **Performance**, **Campaigns**, **AdSets**, **Ads**, **Audiences**,
  **TopCreatives**, **PixelEvents** — domain pages
- **Agents** (`/agents`), **AgentDetails** (`/agents/:agentId`) —
  six-tab agent workspace
- **Users**, **Dashboard** — admin + legacy

## Shared contexts (mounted once, both shells consume)

- `AgentContext` — selected agent across the topbar and pages
- `DateRangeContext` — `today | yesterday | last_7d | last_30d | this_month`
- `LayoutModeContext` — preference + helpers

All three providers wrap the shell dispatcher inside `ProtectedRoute`, so
contexts unmount when the user logs out.

## Toggle UX

`LayoutModeToggle.tsx`:
- Two visual variants: `light` (placed in complex topbar) and `dark`
  (placed in simple sidebar)
- Tapping the toggle calls `setMode(next)` — it does **not** navigate.
  The caller decides whether to redirect, because the user might be on
  a route that exists only in the other shell.
- The simple shell pairs the toggle with a router push to `/action-center`;
  the complex shell pairs it with a push to `/today`.

## Adding a new page

**Complex shell** — add the page under `frontend/src/pages/`, register
the route in `App.tsx` outside `SIMPLE_PATHS`, and add a sidebar entry
to `Layout.tsx`.

**Simple shell** — add the page under `frontend/src/pages/simple/`,
register the route in `App.tsx`, **add the path to `SIMPLE_PATHS`** in
`LayoutModeContext.tsx`, and add a sidebar entry to `SimpleLayout.tsx`.

> Forgetting to update `SIMPLE_PATHS` is the most common bug — the page
> will render but the wrong shell will wrap it.

## Theme

Both shells use the same light-only Tailwind theme (DM Sans body, Syne
display). The simple shell is visually denser at the chrome level
(narrower sidebar, larger numerals) but consumes the same component
library — `Skeleton`, `ConfirmDialog`, `Toast`, etc.

## Related
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — full feature list
- [UNIFIED_DASHBOARD_GUIDE.md](UNIFIED_DASHBOARD_GUIDE.md) — what
  ActionCenter (complex-mode landing) shows
