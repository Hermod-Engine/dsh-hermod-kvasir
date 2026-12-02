# dsh-hermod-kvasir

Hermod 调试回流与知识蒸馏插件。监听画布事件与执行器失败事件，把日志压缩为“症状 → 根因 → 对策”三元组，写入 B 级留痕。

## 第一阶段范围

只做两件事：

1. **事件监听**：订阅画布状态变更、决策节点编辑、执行器失败结果；
2. **B 级留痕**：将事件压缩为结构化三元组并持久化，供 Mimir 后续晋升。

不在第一阶段开发复杂晋升算法、向量检索或自动改写知识。

## 留痕结构（草案）

```json
{
  "symptom": "Magni interference check failed between J1 and enclosure rib",
  "rootCause": "Connector keep-out was not part of the sourcing contract",
  "countermeasure": "Add connector keep-out to sourcing requirements and rerun Magni",
  "evidence": ["run_id", "tool", "error_code"],
  "source": "canvas | executor",
  "tier": "B"
}
```

## 事件来源

- Heimdall：`CanvasHistoryEntry`（`decision-updated`、`proposed`、`accepted`、`rejected`、`reopened` 等）；
- Thor/Magni：`{ passed: false, errors, evidence }` 的结构化失败结果；
- 用户：自由文本覆盖选项时的澄清留痕。

## 纪律

- 不修改 Heimdall 的画布状态，只观察与记录。
- 写入 B 级的知识不得被 Mimir 直接当作推荐依据；必须经过晋升门禁。
- 事件载荷必须结构化，不解析自然语言日志。

## 当前状态

未开始。等待 Heimdall 暴露画布事件与 `@hermod/contracts` 类型包后接入。
