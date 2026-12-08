export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue }

export interface CanvasEventDecisionNode {
  id: string
  field: string
  title: string
  evidence: string
  /** Mimir recommendation attached at gate time; kept for adoption metrics. */
  recommendedOptionId?: string
  recommendationTier?: 'S' | 'A'
  resolution?: {
    optionId?: string
    freeText?: string
    fieldValue?: JsonValue
    resolvedAt: string
  }
}

export interface CanvasEventRiskHotspot {
  id: string
  level: string
  reason: string
  target:
    | { kind: 'decision-node'; nodeId: string }
    | { kind: 'contract-field'; path: string }
}

export interface CanvasEventDebugSuggestion {
  id: string
  cardId: string
  title: string
  detail: string
  expected: string
  status: string
  evidence?: string
  confirmedAt?: string
}

export interface CanvasEventDebugCase {
  id: string
  symptom: string
  reportedAt: string
  status: string
  candidateCardIds: string[]
  suggestions: CanvasEventDebugSuggestion[]
  resolution?: 'passed' | 'failed'
  resolvedAt?: string
  evidence: string[]
}

export interface CanvasEventPayload {
  at: string
  action: string
  summary: string
  canvas: {
    id: string
    stage: string
    state: string
    revision: number
    decisionNodes: CanvasEventDecisionNode[]
    riskHotspots: CanvasEventRiskHotspot[]
    debugCases?: CanvasEventDebugCase[]
    history: { at: string; reason: string; from: string | null; to: string }[]
  }
}

export interface ExecutorResultPayload {
  at: string
  executor: string
  tool: string
  passed: boolean
  library_version: string
  errors: { code: string; message: string; refDes?: string }[]
  evidence: { kind: string; detail: string }[]
  details: Record<string, JsonValue>
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    'hermod/canvas-event'(event: CanvasEventPayload): void
    'hermod/executor-result'(event: ExecutorResultPayload): void
  }
}
