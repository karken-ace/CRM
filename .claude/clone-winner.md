Please keep @.claude/workflow.md and @.claude/requirements.md while you are working.

# Clone Winner Feature

## Overview

Clone Winner analyzes a high-performing video ad using Google Gemini 2.5 Flash, extracts the creative patterns that made it work, and generates 5 new video concepts using Claude Sonnet that share the same core structure but test different narrative angles. Output is a ready-to-brief document.

**Trigger:** User clicks "Clone this winner" on any ad in ACES. Always user-initiated.

**Two-step AI flow:**
1. **Gemini 2.5 Flash** — Watches the raw video and returns structured breakdown (transcript, storyboard, hook, overlays, marketing psychology)
2. **Claude Sonnet** — Takes Gemini analysis + ad performance data → generates 5 new creative concepts

## Critical Rules

- **Store Gemini analysis permanently** against the ad ID. Analysis runs ONLY ONCE per video. All future uses read from stored result.
- **Cache Claude concepts** against `(ad_id + date_range)`. Same ad clicked twice → serve cached result. Cache invalidates manually or after 30 days.
- **Cost:** ~$0.006 per clone. Not a concern.

## Step 1: Gemini Video Analysis

### Flow
1. Fetch ad video URL from Meta API (from ad creative)
2. Upload video to Gemini via `google-generativeai` Python SDK
3. Wait for processing (poll `video_file.state`)
4. Send video + analysis prompt to `gemini-2.5-flash`
5. Parse JSON response
6. Store in database (`creative_analyses` collection/table: `ad_id`, `analysis_json`, `created_at`)

### API Call Pattern
```python
import google.generativeai as genai
genai.configure(api_key=GEMINI_API_KEY)
video_file = genai.upload_file("ad_video.mp4", mime_type="video/mp4")
# Poll until processed
while video_file.state.name == "PROCESSING":
    time.sleep(2)
    video_file = genai.get_file(video_file.name)
model = genai.GenerativeModel("gemini-2.5-flash")
response = model.generate_content([video_file, MASTER_ANALYSIS_PROMPT])
analysis = json.loads(response.text)
```

### Analysis Prompt (exact)
```
Analyze this video advertisement and return ONLY valid JSON.
No preamble, no markdown fences. Exact structure:
{
  "transcript": "<word-for-word transcription>",
  "storyboard": [
    { "time": "0-3s", "visual": "<what is on screen>", "audio": "<what is said>" }
  ],
  "hook": {
    "type": "problem_statement | bold_claim | question | demonstration | social_proof",
    "script": "<exact words in first 3 seconds>",
    "visual": "<what appears on screen in first 3 seconds>",
    "pain_point_or_desire": "<the specific feeling triggered>"
  },
  "text_overlays": [
    { "text": "<text shown>", "purpose": "<why this works for sound-off>" }
  ],
  "cta": {
    "text": "<exact CTA wording>",
    "timing": "<when CTA appears>",
    "friction_level": "low | medium | high"
  },
  "marketing_psychology": {
    "primary_mechanism": "<core reason this converts>",
    "psychological_triggers": ["urgency", "social_proof", ...],
    "winning_formula": "<one paragraph explaining why this works>"
  },
  "format": {
    "style": "ugc | polished | talking_head | b_roll | animation",
    "pacing": "slow | medium | fast",
    "duration_seconds": <number>,
    "product_first_appears_at": <seconds>
  }
}
```

### Output Structure
```json
{
  "transcript": "Still spending hours doing this manually? There's a faster way...",
  "storyboard": [...],
  "hook": { "type": "problem_statement", "script": "...", ... },
  "marketing_psychology": { "primary_mechanism": "...", ... },
  "format": { "style": "ugc", "pacing": "fast", "duration_seconds": 22, ... }
}
```

## Step 2: Claude Concept Generation

### Flow
1. Retrieve stored Gemini analysis from DB
2. Get ad performance data (ROAS, hook rate, hold rate, top audience segment)
3. Build prompt with analysis + performance context
4. Call Claude Sonnet (`claude-sonnet-4-20250514`)
5. Parse JSON, cache against `(ad_id, date_range)`

### API Call Pattern
```python
import anthropic
client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
response = client.messages.create(
    model="claude-sonnet-4-20250514",
    max_tokens=2000,
    messages=[{"role": "user", "content": prompt}]
)
clean = response.content[0].text.replace("```json", "").replace("```", "").strip()
concepts = json.loads(clean)
```

### Concept Generation Prompt (exact)
```
You are a Senior Performance Creative Lead.
Below is the analysis of a high-performing video ad and its performance data.
Use this as your "Success Blueprint."

=== WINNING AD ANALYSIS ===
{gemini_analysis_json}

=== PERFORMANCE DATA ===
ROAS: {roas}x  |  Hook rate: {hook_rate}%  |  Hold rate: {hold_rate}%
Top converting audience: {top_audience}

Generate 5 new video concepts that retain the "Winning DNA" of the original
while testing different narrative angles.

Return ONLY valid JSON. No preamble, no markdown:
{
  "winning_dna": "<one sentence: core mechanism to preserve>",
  "concepts": [
    {
      "angle": "The Problem | The Secret | The Comparison | The FOMO | The Expert",
      "angle_rationale": "<why this angle tests something new>",
      "hook": {
        "visual": "<what appears on screen 0-3s>",
        "verbal": "<exact words spoken 0-3s>"
      },
      "visual_script": [
        { "time": "0-3s", "scene": "<description>" },
        { "time": "3-10s", "scene": "<description>" },
        { "time": "10-20s", "scene": "<description>" },
        { "time": "20-25s", "scene": "<description>" }
      ],
      "voiceover": "<full script>",
      "text_overlays": [
        { "text": "<on-screen text>", "timing": "<when>" }
      ],
      "cta": "<direct, low-friction closing line>"
    }
  ]
}

CONSTRAINTS:
- Preserve the winning mechanism exactly — change the angle, not the formula
- Every script must sound like a real person talking, not an ad
- Keep each concept under 25 seconds
- Make the 5 concepts distinct enough for separate A/B tests
```

### Template Variables
| Variable | Source |
|----------|--------|
| `{gemini_analysis_json}` | Full JSON from Step 1 (JSON.stringify) |
| `{roas}` | Ad's ROAS from Meta API, 1 decimal |
| `{hook_rate}` | Hook rate %, integer |
| `{hold_rate}` | Hold rate %, integer |
| `{top_audience}` | Top age/gender segment, e.g. "Women 35-44" |

## UI Rendering

After both API calls complete, show 4 sections:

1. **Winning DNA summary** — One sentence from Claude describing core mechanism
2. **5 concept cards** — Expandable, each shows: angle name, hook (visual + verbal), voiceover script, text overlays, CTA
3. **Hook selector** — 5 hook options as selectable cards, one selectable at a time
4. **Send to team** — Posts selected concept as brief to Slack or copies to clipboard

## Error Handling

| Error | Action |
|-------|--------|
| Gemini video upload fails | Retry once after 5s. If still fails, show message asking user to describe video manually |
| Claude returns malformed JSON | Strip markdown fences, try parse. If fails, retry once with stricter suffix |
| Video > 10 minutes | Reject at upload: "Too long. Works best with ads under 3 minutes." |

## Implementation Checklist

### Backend (Agent — Python)
- [ ] Add `GEMINI_API_KEY` to environment/config
- [ ] Install `google-generativeai` package
- [ ] Add `creative_analyses` collection: `ad_id`, `analysis_json`, `created_at`
- [ ] Add `concept_cache` collection: `ad_id`, `date_range`, `concepts_json`, `created_at`
- [ ] Implement `/api/clone-winner` endpoint
- [ ] Endpoint flow: check cache → if miss → fetch video URL from Meta → upload to Gemini → store analysis → call Claude → cache & return

### Backend (Node.js)
- [ ] Add `ANTHROPIC_API_KEY` to environment/config (or use existing OpenAI pattern)
- [ ] Add proxy route for clone-winner endpoint
- [ ] Or implement Claude call directly in Node.js backend

### Frontend
- [ ] "Clone this winner" button on ad cards triggers endpoint
- [ ] Loading shimmer while AI runs (~5-10 seconds)
- [ ] Render 5 concept cards in expandable list
- [ ] Hook selector: tappable cards, one selectable at a time
- [ ] "Send to team" / "Copy to clipboard" button
