<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> Pre-release: Hermod 0.1.0 is published on npm (`dsh-hermod@0.1.0` plus seven plugin packages); the beta can still install from local tarballs.

Hermod's debugging reflux and knowledge distillation plugin. It listens to canvas events and executor failure events, compresses them into B-tier "symptom → root cause → countermeasure" triples, and persists them for Mimir's B → P → A promotion gate to consume.

## Architecture

[![Kvasir reflux and B-tier trace flow](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.en.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.en.svg)

*Canvas and executor events are compressed into B-tier traces; promotion and recommendations stay in Mimir.*

## Current status (Milestone 9-P7 / clarification trace regression)

- Listens to `hermod/canvas-event` (Heimdall, all actions)
- Listens to `hermod/executor-result` (Thor / Magni)
- Records executor **failures** only; all canvas events are recorded
- B-tier records are written to JSONL and kept in a bounded in-memory ring
- Tool `kvasir_recent_traces` reads the most recent traces
- Canvas corrections and clarification traces: `decision-resolved` records retain `nodeId` / `field` / the chosen `optionId` or free text, and write `resolved:<field>=<choice>` evidence; for `advance` with no pending decisions but existing risk hotspots, the highest-severity hotspot generates the root cause; `revised` / `module-assigned` / `module-removed` / `hotspot-marked` each have a deterministic countermeasure

## Record structure

```json
{
  "id": "kv_...",
  "at": "2026-12-03T00:00:00.000Z",
  "tier": "B",
  "source": "canvas | executor",
  "symptom": "thor/thor_export_step failed: KICAD_MISSING.",
  "rootCause": "kicad-cli not found.",
  "countermeasure": "Install KiCad (kicad-cli) or use a non-KiCad fallback, then retry.",
  "evidence": ["KICAD_MISSING: kicad-cli not found.", "kicad_cli: missing"],
  "refs": { "executor": "thor", "tool": "thor_export_step", "library_version": "..." }
}
```

Canvas events carry `canvasId`, `action`, `stage`, and `state`, and extract evidence from decision nodes/risk hotspots; `decision-resolved` additionally writes `nodeId`, `field`, and the chosen `optionId`/`freeText`; when the decision node carries a Mimir recommendation, `recommendedOptionId` and `recommendationTier` are written as well, so that Mimir's `mimir_recommendation_stats` can compute adoption/divergence rates (other traces are unaffected). `decision-resolved` is mapped by Mimir's `deriveTarget` to the `CANVAS_DECISION_RESOLVED` retrieval target. A debug session's `debug-reported` / `debug-confirmed` write `caseId`, `field: debug.confirmed`, and `candidateCardIds`; `debug-confirmed` is recorded only when a session first enters `confirmed`, for Mimir to map to `CANVAS_DEBUG_CONFIRMED`. Executor failures map actionable countermeasures based on error codes (such as `MISSING_MPN`, `OUT_OF_ENCLOSURE`, `KICAD_MISSING`, `DRC_ERROR`, `STRESS_LIMIT_EXCEEDED`, `THERMAL_LIMIT_EXCEEDED`, `PIO_MISSING`, `FIRMWARE_BUILD_FAILED`, `BUILD_TIMEOUT`).

## Event contract

```ts
// Heimdall
interface HermodCanvasEvent {
  at: string
  action:
    | 'advance'
    | 'decision-resolved'
    | 'accepted'
    | 'rejected'
    | 'opened'
    | 'revised'
    | 'module-assigned'
    | 'module-removed'
    | 'hotspot-marked'
    | 'debug-reported'
    | 'debug-confirmed'
  summary: string
  canvas: CanvasSnapshot
}

// Thor / Magni
interface ExecutorResultEvent {
  at: string
  executor: string
  tool: string
  passed: boolean
  library_version: string
  errors: { code: string; message: string; refDes?: string }[]
  evidence: { kind: string; detail: string }[]
  details: Record<string, JsonValue>
}
```

Event payloads are pure JSON; Kvasir does not import source code from other repositories.

## Configuration

| Field | Default | Description |
|---|---|---|
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl` (falls back to `.hermod/kvasir-traces.jsonl` if absent) | JSONL trace file |
| `maxRecords` | `500` | In-memory ring limit |
| `recordPassingResults` | `false` | Whether passing executor results are also recorded |

## Tools

`kvasir_recent_traces({ limit? })` returns the most recent B-tier records (20 by default), including `tracePath` and structured `records`.

## Discipline

- Does not modify the Heimdall canvas state; observes and records only.
- B-tier knowledge must not be used directly by Mimir as a recommendation basis; it must pass Mimir's B → P → A promotion gate (`mimir_promotion_candidates` / `mimir_promote_candidates` / `mimir_review_promotion`), and P-tier is likewise not recommendable.
- File write failures only warn and do not block the tool pipeline.

## Development

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Test coverage: canvas event compression, executor failure compression, unknown error code fallback, event listening, JSONL persistence, recent-record limit.

## Next steps

- Mimir already provides read-only retrieval (`mimir_search_traces`, with structured filters for stage / field / code / executor / tool) and the B → P → A promotion gate; Kvasir is only responsible for producing high-quality B-tier triples—classification, promotion, and review do not live in this repository;
- Kvasir itself may later add a local retrieval interface by canvasId;
- Integrate DSH session events for cross-session persistence.
