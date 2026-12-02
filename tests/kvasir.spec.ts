import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { apply } from '../src/index.js'
import type {
  CanvasEventPayload,
  ExecutorResultPayload,
} from '../src/events.js'
import {
  compressCanvasEvent,
  compressExecutorResult,
  type KvasirRecord,
} from '../src/records.js'

function canvasEvent(
  overrides: Partial<CanvasEventPayload> = {},
): CanvasEventPayload {
  return {
    at: '2026-12-03T00:00:00.000Z',
    action: 'advance',
    summary: 'Stage sourcing blocked: missing contract fields.',
    canvas: {
      id: 'cv_1',
      stage: 'sourcing',
      state: 'Draft',
      revision: 1,
      decisionNodes: [
        {
          id: 'dn_1',
          field: 'powerBudget',
          title: '补充选型阶段字段：powerBudget',
          evidence: '字段 powerBudget 缺失或为空。',
        },
      ],
      riskHotspots: [
        {
          id: 'rh_1',
          level: 'Warning',
          reason: '契约字段 powerBudget 缺失。',
          target: { kind: 'decision-node', nodeId: 'dn_1' },
        },
      ],
      history: [],
    },
    ...overrides,
  }
}

function executorEvent(
  overrides: Partial<ExecutorResultPayload> = {},
): ExecutorResultPayload {
  return {
    at: '2026-12-03T00:00:00.000Z',
    executor: 'thor',
    tool: 'thor_export_step',
    passed: false,
    library_version: 'x',
    errors: [{ code: 'KICAD_MISSING', message: 'kicad-cli not found.' }],
    evidence: [{ kind: 'kicad_cli', detail: 'missing' }],
    details: {},
    ...overrides,
  }
}

interface RecentTracesResult {
  passed: boolean
  count: number
  tracePath: string
  records: KvasirRecord[]
}

function setup(tracePath: string): {
  tools: ToolDefinition[]
  emitCanvas: (event: CanvasEventPayload) => void
  emitExecutor: (event: ExecutorResultPayload) => void
} {
  const handlers = new Map<string, (event: unknown) => void>()
  const tools: ToolDefinition[] = []
  const ctx = {
    on(name: string, handler: (event: unknown) => void) {
      handlers.set(name, handler)
      return () => handlers.delete(name)
    },
    tools: {
      register(definition: ToolDefinition) {
        tools.push(definition)
        return () => tools.splice(tools.indexOf(definition), 1)
      },
    },
    logger: () => ({
      error() {},
      warn() {},
      info() {},
      debug() {},
    }),
  } as unknown as Context

  apply(ctx, { tracePath, maxRecords: 100, recordPassingResults: false })

  return {
    tools,
    emitCanvas: (event) => handlers.get('hermod/canvas-event')?.(event),
    emitExecutor: (event) => handlers.get('hermod/executor-result')?.(event),
  }
}

describe('Kvasir compression', () => {
  it('turns a blocked canvas event into a triage record', () => {
    const record = compressCanvasEvent(canvasEvent())

    expect(record.tier).toBe('B')
    expect(record.source).toBe('canvas')
    expect(record.symptom).toContain('unresolved decision')
    expect(record.rootCause).toContain('powerBudget')
    expect(record.countermeasure).toContain('hermod_resolve_decision')
    expect(record.evidence.some((item) => item.includes('Warning'))).toBe(true)
    expect(record.refs.canvasId).toBe('cv_1')
  })

  it('turns an executor failure into an actionable record', () => {
    const record = compressExecutorResult(executorEvent())

    expect(record?.source).toBe('executor')
    expect(record?.symptom).toContain('KICAD_MISSING')
    expect(record?.countermeasure).toContain('Install KiCad')
    expect(compressExecutorResult(executorEvent({ passed: true }))).toBeUndefined()
  })

  it('falls back to a generic countermeasure for unknown codes', () => {
    const record = compressExecutorResult(
      executorEvent({
        errors: [{ code: 'SOMETHING_NEW', message: 'unexpected' }],
      }),
    )
    expect(record?.countermeasure).toContain('SOMETHING_NEW')
  })
})

describe('Kvasir plugin integration', () => {
  it('records canvas and executor events and writes JSONL', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kvasir-'))
    const tracePath = join(dir, 'trace.jsonl')
    const { tools, emitCanvas, emitExecutor } = setup(tracePath)

    emitCanvas(canvasEvent())
    emitExecutor(executorEvent())
    emitExecutor(executorEvent({ passed: true }))

    const tool = tools.find((entry) => entry.name === 'kvasir_recent_traces')
    expect(tool).toBeDefined()
    const exec = { signal: new AbortController().signal } as unknown as ToolRunContext
    const result = (await tool!.execute({ limit: 10 }, exec)) as RecentTracesResult

    expect(result.count).toBe(2)
    expect(result.records.map((record) => record.source)).toEqual([
      'canvas',
      'executor',
    ])

    const lines = readFileSync(tracePath, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    const first = JSON.parse(lines[0] as string) as { tier: string }
    expect(first.tier).toBe('B')
  })

  it('honors the recent limit', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kvasir-'))
    const { tools, emitCanvas } = setup(join(dir, 'trace.jsonl'))

    emitCanvas(canvasEvent())
    emitCanvas(canvasEvent({ action: 'accepted', summary: 'Canvas accepted.' }))
    emitCanvas(canvasEvent({ action: 'rejected', summary: 'Canvas rejected.' }))

    const tool = tools.find((entry) => entry.name === 'kvasir_recent_traces')
    const exec = { signal: new AbortController().signal } as unknown as ToolRunContext
    const result = (await tool!.execute({ limit: 2 }, exec)) as RecentTracesResult

    expect(result.count).toBe(2)
    expect(result.records[1]?.symptom).toContain('rejected')
  })
})
