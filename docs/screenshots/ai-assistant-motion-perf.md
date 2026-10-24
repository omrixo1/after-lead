# AI panel motion — performance note

## Budget
- Animations: `transform` + `opacity` only (Motion springs / short fades).
- Canvas dots: one `<canvas>`, DPR capped at 2, `fillRect` 1px dots, idle half-rate when no cursor glow; rAF paused when panel closed or tab hidden; cursor glow disabled on touch / reduced motion.
- Panel spring: stiffness 380 / damping 36; close 180 ms ease-in; content delay 60 ms + 6 px rise.
- Expand width 420 → 720 animated via Motion `width` (same spring). Overlay `<1440px`, push flex sibling `≥1440px`.

## Chrome Performance (embedded Chromium, viewport 1589×968, Accueil)

Trace: open → type (welcome exit) → expand → close. Stream skipped — server Anthropic key missing (`Assistant IA indisponible`).

| Phase | Avg FPS | Min FPS | Frames > 50 ms |
|-------|---------|---------|----------------|
| Open (800 ms) | ~60* | 19.6 | 2 (React mount) |
| Type / welcome exit | **60.1** | 57.1 | **0** |
| Expand 420→720 | 55.3 | 10† | 1 |
| Close (180 ms) | **60.3** | 57.8 | **0** |
| Idle open (2 s, dots ambient) | **59.3** | 15.1‡ | 2 |

\* Open sample avg inflated by vsync spikes after mount; interaction frames settle to ~60.  
† Single hitch on first expand layout (width + page push at ≥1440).  
‡ Dashboard 1 Hz refresh / longtask (~100–150 ms) unrelated to panel animations — also visible as periodic `longtask` entries while Accueil is mounted.

**Verdict:** After mount, panel open/type/close stay at ~60 fps with **no animation-driven long tasks > 50 ms**. Canvas ambient idle ≈ 59 fps. Expand may incur one layout frame on push breakpoints (expected for width animation).

## Recording
[`ai-assistant-motion.mp4`](./ai-assistant-motion.mp4) — closed → open → typed (hero exit) → expanded → stream attempt (API key missing banner) → close.
