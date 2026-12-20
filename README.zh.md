<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-kvasir —— Hermod 本地留痕

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [文档门户](https://hermod-engine.github.io/.github/)

> 预发布：`dsh-hermod@0.2.0` 已作为 Hermod Bundle 的一部分发布到 npm。

Kvasir 监听画布与执行器中发生的一切，并写入紧凑的本地留痕。这些留痕让设计决策可审计，也为 Mimir 提供经人工审核晋升的原始素材——它们从不直接参与推荐。

## 它能为你做什么

- **记录决策与结果。** 决策解答保留节点、字段、所选选项与证据（`resolved:<field>=<choice>`），在展示过推荐时还会记录推荐选项与分档——作为采纳指标的原始数据。
- **记录检查点、调试与升级。** 画布推进、风险热点、提案修订、模块变更、调试上报/确认与应用升级决策，会被压缩为确定性的「症状 → 根因 → 对策」式记录，并引用相关卡片与字段。
- **记录执行器结果。** 记录 Thor、Magni 与 Brokkr 的结果（`hermod/executor-result`），默认只记录失败项（可通过配置包含通过项），含工具、执行器、错误码与证据摘要。
- **全部保持在 B 级。** 记录以 JSONL 保存在本地并标记为 B 级；Mimir 只读暴露这些记录，必须经过确定性 B → P 门禁与人工审核才能成为 A 级。
- **绝不阻塞设计流程。** 写入留痕失败时只告警，工具或画布操作继续执行。

## 架构一览

[![Kvasir 回流流程](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.zh.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-kvasir/main/docs/diagrams/reflux-flow.zh.svg)

*画布事件与执行器结果被压缩为本地 B 级留痕，供 Mimir 只读检索与晋升。*

## 记录内容

| 事件 | 留痕内容 |
| --- | --- |
| 决策解答（`decision-resolved`） | `nodeId`、`field`、`optionId`、resolved 证据，如有推荐则含推荐选项/分档 |
| 画布推进/检查点 | 门禁结果、最高严重级热点作为根因、确定性对策 |
| 标记风险热点 | 严重级、字段、原因 |
| 提案修订/模块分配或移除 | 变更摘要与受影响模块 |
| 调试上报/确认 | `caseId`、候选卡，确认时含 `field: debug.confirmed` |
| 执行器结果 | 执行器、工具、passed、错误与证据摘要 |
| 升级应用/暂缓 | 提案、卡片、类型与结果 |

## 工具

- `kvasir_recent_traces({ limit? })` 返回最近的 B 级记录（默认 20 条），含留痕文件路径与结构化记录。

## 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `tracePath` | `$DSH_HOME/kvasir-traces.jsonl`（回退 `.hermod/kvasir-traces.jsonl`） | JSONL 留痕文件 |
| `maxRecords` | `500` | 内存环形上限 |
| `recordPassingResults` | `false` | 是否也记录通过的执行器结果 |

## 边界

- Kvasir 只记录，从不修改画布状态或批准知识。
- 所有记录都是 B 级，在晋升并获批之前不进入推荐。
- 留痕文件保存在本机 `$DSH_HOME`；分享诊断包前请检查路径。

## 开发

```sh
cd dsh-hermod-kvasir
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

另见[状态与边界](https://github.com/Hermod-Engine/.github/blob/main/docs/status.zh.md)与[文档门户](https://hermod-engine.github.io/.github/)。
