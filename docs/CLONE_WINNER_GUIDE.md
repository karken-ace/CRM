# Clone Winner — Creative Cloning Pipeline

Clone Winner takes a winning video ad and produces five fresh concepts that
preserve its winning DNA. It is a two-step AI pipeline: Gemini analyses the
video, Claude generates the concepts.

> The internal product spec lives in `.claude/clone-winner.md`. This guide is
> the developer reference for how the feature is wired up across services.

## Pipeline

```
       ┌──────────────────────────────────────────────────────┐
       │              POST /api/clone-winner                  │
       │   body: { agent_id, ad_id, creative_id, performance, │
       │           date_range, demo_video_path? }             │
       └───────────────────────────┬──────────────────────────┘
                                   │
                                   ▼
              ┌────────────────────────────────────────┐
              │  Step 0 — Cache lookup                 │
              │  ConceptCache.findOne(ad_id, range)    │
              │  • hit + not demo + not expired → 200  │
              │  • else continue                       │
              └─────────────────┬──────────────────────┘
                                │
                                ▼
              ┌────────────────────────────────────────┐
              │  Step 1 — Gemini analysis (via agent)  │
              │  POST {AGENT}/meta/creatives/          │
              │       clone-analyze          (default) │
              │       clone-analyze-local    (demo)    │
              │  • returns structured analysis JSON    │
              │  • persisted to CreativeAnalysis       │
              │    keyed by ad_id                      │
              │  • if agent OFFLINE or no video URL,   │
              │    fall back to demo data (NOT cached) │
              └─────────────────┬──────────────────────┘
                                │
                                ▼
              ┌────────────────────────────────────────┐
              │  Step 2 — Claude concept generation    │
              │  utils/cloneWinner.ts                  │
              │  generateConcepts(analysis, perf)      │
              │  • model: claude-sonnet                │
              │  • output: { winning_dna, concepts[5] }│
              │  • cached in ConceptCache for 30 days  │
              │    UNLESS source analysis was demo     │
              └─────────────────┬──────────────────────┘
                                │
                                ▼
              ┌────────────────────────────────────────┐
              │  Response                              │
              │  { success, data: {                    │
              │      gemini_analysis,                  │
              │      concepts,                         │
              │      winning_dna,                      │
              │      from_cache } }                    │
              └────────────────────────────────────────┘
```

## Backend

### Route — `backend/src/routes/clone-winner.ts`
- `POST /api/clone-winner` — orchestrates the pipeline above
- Auth: `authenticate` + `requireRoles('USER', 'ADMIN')`
- Required body: `agent_id`, `ad_id`, `creative_id`
- Optional: `performance` (`roas`, `hook_rate`, `hold_rate`, `top_audience`),
  `date_range` (default `last_30d`), `demo_video_path`, `ad_name`

### Concept generator — `backend/src/utils/cloneWinner.ts`
- `generateConcepts(analysis, perf): Promise<ConceptResult>`
- Uses the Claude Sonnet API with `CONCEPT_GENERATOR_PROMPT`
- Returns `{ winning_dna: string, concepts: Concept[] }` where each concept
  carries `angle`, `angle_rationale`, `hook`, `visual_script`, `voiceover`,
  `text_overlays`, and pacing metadata

### Models
- `CreativeAnalysis` — `{ ad_id, video_id, creative_name, gemini_analysis,
  created_at }`. One row per ad. The Gemini output is reused indefinitely.
- `ConceptCache` — `{ ad_id, date_range, concepts_json, expires_at }`. TTL
  index on `expires_at` auto-removes expired rows. Unique on
  `(ad_id, date_range)`.

### Demo mode
Triggered when:
- The selected agent is not `ONLINE`, **or**
- Gemini analysis via the agent fails (timeout, gated source URL with no
  recovery, network error)

Behavior:
- Returns realistic pre-built skincare-themed analysis + concepts so the
  full UI can be demonstrated
- **Does not** persist to `CreativeAnalysis` or `ConceptCache`
- Existing rows with `video_id === 'demo'` (from older code) are treated as
  no-cache so the next real attempt re-runs Gemini

## Agent

### `POST /meta/creatives/clone-analyze`
Default path. Resolves the creative for `creative_id`, downloads the MP4,
runs Gemini 2.5 Flash on the video bytes, returns structured analysis.

If the MP4 is gated (typical for cross-posted Reels), falls back to
**authenticated preview-iframe extraction**:
1. Fetch the ad's Facebook preview iframe with the long-lived token
2. Parse out the `video_id`
3. Match it against the Meta Graph `/{video_id}/source` endpoint
4. Stream the bytes into Gemini

`ad_id` in the request body enables this fallback path.

### `POST /meta/creatives/clone-analyze-local`
Used when `demo_video_path` is supplied. Reads a local MP4 from disk
(under the agent's allowed roots) and runs the same Gemini analysis.
Useful for QA and offline demos.

Response shape (both endpoints):
```json
{
  "status": "success",
  "video_id": "1234567890",
  "creative_name": "Spring UGC v3",
  "analysis": { /* see Gemini output schema below */ }
}
```

### Gemini output schema
```
transcript          string
storyboard          [{ time, visual, audio }]
hook                { type, script, visual, pain_point_or_desire }
text_overlays       [{ text, purpose }]
cta                 { text, timing, friction_level }
marketing_psychology{ primary_mechanism,
                      psychological_triggers[],
                      winning_formula }
format              { style, pacing, duration_seconds,
                      product_first_appears_at }
```

## Frontend — `frontend/src/components/CloneWinnerPanel.tsx`
- Right-rail panel surfaced from the Ads list and Top Creatives
- Shows live progress through Step 1 / Step 2
- Renders the storyboard, hook breakdown, psychology, and each concept
  card with copy-to-clipboard
- Surfaces `from_cache` so users know when they're seeing cached output
- Hides the "regenerate" affordance while the agent is not ONLINE

## Performance & cost notes
- Gemini analysis is the expensive step (multi-megabyte video upload +
  vision inference). It runs **at most once per ad** across the lifetime
  of the deployment.
- Concept generation is text-only and re-runs every 30 days per
  `(ad_id, date_range)` — cheap.
- Demo mode keeps the UI demo-able with zero API spend, but never writes
  through to the cache.

## Failure modes
- **Agent OFFLINE** → demo response, error string set on
  `gemini_error` for the UI to surface
- **Gated source URL with no preview-iframe fallback** → demo response
- **Claude rate limit** → propagated as a 502 to the frontend with
  retry guidance
- **Cache TTL elapsed but Gemini analysis still present** → only Claude
  re-runs; Gemini result is reused (this is the intended path)

## Related
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — feature overview
- [DUAL_MODE_UI_GUIDE.md](DUAL_MODE_UI_GUIDE.md) — where the panel surfaces
  in each shell
- `.claude/clone-winner.md` — product spec
