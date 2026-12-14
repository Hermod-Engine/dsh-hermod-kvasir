<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> 预发布：Hermod 0.1.0 已发布到 npm（`dsh-hermod@0.1.0` 及七个插件包）；内测仍可通过本地 tarball 安装。

Hermod 调试回流与知识蒸馏插件。监听画布事件与执行器失败事件，压缩为 B 级“症状 → 根因 → 对策”三元组并持久化，供 Mimir 的 B → P → A 晋升门禁消费。

## 架构

[![Kvasir 回流与 B 级留痕流程](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.zh.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.zh.svg)

*画布与执行器事件压缩为 B 级留痕；晋升与推荐仍由 Mimir 负责。*

## 当前状态（Milestone 9-P7 / 澄清留痕回归）

- 监听 `hermod/canvas-event`（Heimdall，全部动作）
- 监听 `hermod/executor-result`（Thor / Magni）
- 只记录执行器**失败**；画布事件全部记录
- B 级记录写入 JSONL，并在内存中保留有界 ring
- 工具 `kvasir_recent_traces` 读取最近留痕
- 画布纠正与澄清留痕：`decision-resolved` 记录保留 `nodeId` / `field` / 已选 `optionId` 或自由文本，写入 `resolved:<field>=<choice>` 证据；`advance` 在无未决决策但存在风险热点时，用最高严重级别的热点生成根因；`revised` / `module-assigned` / `module-removed` / `hotspot-marked` 各有确定性对策

## 记录结构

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

画布事件会带上 `canvasId`、`action`、`stage`、`state`，并从决策节点/风险热点提取证据；`decision-resolved` 额外写入 `nodeId`、`field` 与已选 `optionId`/`freeText`；当决策节点带 Mimir 推荐时，同时写入 `recommendedOptionId` 与 `recommendationTier`，供 Mimir 的 `mimir_recommendation_stats` 计算采纳/偏离率（其余留痕不受影响）。`decision-resolved` 由 Mimir 的 `deriveTarget` 映射为 `CANVAS_DECISION_RESOLVED` 检索目标。调试会话的 `debug-reported` / `debug-confirmed` 会写入 `caseId`、`field: debug.confirmed` 与 `candidateCardIds`；只有会话首次进入 `confirmed` 时才记录 `debug-confirmed`，供 Mimir 映射为 `CANVAS_DEBUG_CONFIRMED`。执行器失败会根据错误码映射可执行的对策（如 `MISSING_MPN`、`OUT_OF_ENCLOSURE`、`KICAD_MISSING`、`DRC_ERROR`、`STRESS_LIMIT_EXCEEDED`、`THERMAL_LIMIT_EXCEEDED`、`PIO_MISSING`、`FIRMWARE_BUILD_FAILED`、`BUILD_TIMEOUT`）。

## 事件契约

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

事件载荷是纯 JSON，Kvasir 不 import 其他仓库源码。

## 配置

| 字段 | 默认值 | 说明 |
|---|---|---|
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl`（无则 `.hermod/kvasir-traces.jsonl`） | JSONL 留痕文件 |
| `maxRecords` | `500` | 内存 ring 上限 |
| `recordPassingResults` | `false` | 是否也记录成功的执行器结果 |

## 工具

`kvasir_recent_traces({ limit? })` 返回最近的 B 级记录（默认 20 条），包含 `tracePath` 与结构化 `records`。

## 纪律

- 不修改 Heimdall 画布状态，只观察与记录。
- B 级知识不得被 Mimir 直接当作推荐依据；必须经过 Mimir 的 B → P → A 晋升门禁（`mimir_promotion_candidates` / `mimir_promote_candidates` / `mimir_review_promotion`），且 P 级同样不可推荐。
- 写文件失败只告警，不阻断工具流水线。

## 开发

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

测试覆盖：画布事件压缩、执行器失败压缩、未知错误码回退、事件监听、JSONL 落盘、最近记录上限。

## 后续

- Mimir 已接入只读检索（`mimir_search_traces`，支持 stage / field / code / executor / tool 结构化过滤）与 B → P → A 晋升门禁；Kvasir 只负责产出高质量 B 级三元组，分类、晋升与审核不在本仓库；
- Kvasir 自身后续可增加按 canvasId 的本地检索接口；
- 接入 DSH session 事件做跨会话持久化。
