<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir — Hermod local trace capture

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> Pre-release: `dsh-hermod@0.2.0` is published on npm as part of the Hermod bundle.

Kvasir listens to what happens on Hermod canvases and in the executors, and writes compact local traces. These traces make design decisions auditable and give Mimir the raw material for human-reviewed promotion — they never feed recommendations directly.

## What it does for you

- **Records decisions and their outcomes.** Decision answers keep the node, field, chosen option and evidence (`resolved:<field>=<choice>`), plus the recommended option and tier when a recommendation was shown — the basis for adoption metrics.
- **Captures checkpoints, debug and upgrades.** Canvas advances, risk hotspots, proposal revisions, module changes, debug reports/confirmations and applied upgrade decisions are compressed into deterministic "symptom → root cause → countermeasure" style records with references to the relevant card and field.
- **Captures executor results.** Thor, Magni and Brokkr outcomes (`hermod/executor-result`) are recorded when they fail (passing results only if configured), including tool, executor, error codes and evidence summary.
- **Keeps everything at level B.** Records are stored locally in JSONL and marked as level B; Mimir exposes them read-only and requires promotion through the deterministic B → P gate plus human review before they can become A.
- **Never blocks the design flow.** If writing a trace fails, Kvasir warns and lets the tool or canvas operation continue.

## Architecture at a glance

[![Kvasir reflux flow](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.en.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.en.svg)

*Canvas events and executor results compressed into local B-tier traces, read-only for Mimir search and promotion.*

## What gets recorded

| Event | Trace content |
| --- | --- |
| Decision answered (`decision-resolved`) | `nodeId`, `field`, `optionId`, resolved evidence, recommendation option/tier if present |
| Canvas advance / checkpoint | Gate result, highest-severity hotspot as root cause, deterministic countermeasure |
| Risk hotspot marked | Severity, field, reason |
| Proposal revised / module assigned or removed | Change summary and affected modules |
| Debug reported / confirmed | `caseId`, candidate cards, `field: debug.confirmed` when confirmed |
| Executor result | Executor, tool, passed flag, errors and evidence summary |
| Upgrade applied / deferred | Proposal, card, kind and outcome |

## Tools

- `kvasir_recent_traces({ limit? })` returns the most recent B-tier records (20 by default) with the trace file path and structured records.

## Configuration

| Field | Default | Description |
| --- | --- | --- |
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl` (fallback `.hermod/kvasir-traces.jsonl`) | JSONL trace file |
| `maxRecords` | `500` | In-memory ring limit |
| `recordPassingResults` | `false` | Also record passing executor results |

## Limits

- Kvasir records only; it never modifies canvas state or approves knowledge.
- All records are level B and excluded from recommendations until promoted and approved.
- Trace files stay local under `$DSH_HOME`; review paths before sharing a diagnostics bundle.

## Development

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

See [Status and limits](https://github.com/Hermod-Engine/.github/blob/main/docs/status.md) and the [documentation portal](https://hermod-engine.github.io/.github/).
