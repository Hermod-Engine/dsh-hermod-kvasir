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
  canvasOverrides: Partial<CanvasEventPayload['canvas']> = {},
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
      ...canvasOverrides,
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

  it('preserves the chosen option of a resolved decision', () => {
    const record = compressCanvasEvent(
      canvasEvent(
        {
          action: 'decision-resolved',
          summary: 'Decision dn_1 resolved with manual_supply.',
        },
        {
          decisionNodes: [
            {
              id: 'dn_1',
              field: 'powerBudget',
              title: '补充选型阶段字段：powerBudget',
              evidence: '字段 powerBudget 缺失或为空。',
              resolution: {
                optionId: 'manual_supply',
                resolvedAt: '2026-12-03T00:01:00.000Z',
              },
              recommendedOptionId: 'manual_supply',
              recommendationTier: 'A',
            },
          ],
          history: [
            {
              at: '2026-12-03T00:01:00.000Z',
              reason: 'decision-answered',
              from: 'Draft',
              to: 'Draft',
            },
          ],
        },
      ),
    )

    expect(record.refs.field).toBe('powerBudget')
    expect(record.refs.nodeId).toBe('dn_1')
    expect(record.refs.optionId).toBe('manual_supply')
    expect(record.refs.recommendedOptionId).toBe('manual_supply')
    expect(record.refs.recommendationTier).toBe('A')
    expect(record.evidence).toContain('resolved:powerBudget=manual_supply')
    expect(record.symptom).toContain('manual_supply')
    expect(record.countermeasure).toContain('powerBudget')
  })

  it('uses the highest-severity hotspot when a gate fails without open decisions', () => {
    const record = compressCanvasEvent(
      canvasEvent(
        { action: 'advance', summary: 'Gate electrical blocked.' },
        {
          decisionNodes: [
            {
              id: 'dn_1',
              field: 'powerBudget',
              title: '补充选型阶段字段：powerBudget',
              evidence: 'resolved',
              resolution: {
                optionId: 'manual_supply',
                resolvedAt: '2026-12-03T00:01:00.000Z',
              },
            },
          ],
          riskHotspots: [
            {
              id: 'rh_warning',
              level: 'Warning',
              reason: '网表与原理图存在差异。',
              target: { kind: 'contract-field', path: 'schematicPath' },
            },
            {
              id: 'rh_critical',
              level: 'Critical',
              reason: 'DRC 未通过：DRC_ERROR。',
              target: { kind: 'contract-field', path: 'boardPath' },
            },
          ],
        },
      ),
    )

    expect(record.rootCause).toBe('Critical: DRC 未通过：DRC_ERROR。')
    expect(record.countermeasure).toContain('boardPath')
  })

  it('turns a hotspot-marked event into a field-level trace', () => {
    const record = compressCanvasEvent(
      canvasEvent(
        { action: 'hotspot-marked', summary: 'Marked Critical hotspot on cv_1.' },
        {
          riskHotspots: [
            {
              id: 'rh_1',
              level: 'Critical',
              reason: 'USB 供电余量不足。',
              target: { kind: 'contract-field', path: 'powerBudget' },
            },
          ],
        },
      ),
    )

    expect(record.rootCause).toBe('Critical: USB 供电余量不足。')
    expect(record.countermeasure).toContain('powerBudget')
  })

  it('distinguishes revised and module events from generic canvas state', () => {
    const revised = compressCanvasEvent(
      canvasEvent({ action: 'revised', summary: 'Revised 1 contract field(s) on cv_1.' }),
    )
    expect(revised.countermeasure).toContain('contract diff')
    expect(revised.rootCause).toContain('revision 1')

    const assigned = compressCanvasEvent(
      canvasEvent({ action: 'module-assigned', summary: 'Placed USB-C into slot port.' }),
    )
    expect(assigned.countermeasure).toContain('sourcing and electrical gates')

    const removed = compressCanvasEvent(
      canvasEvent({ action: 'module-removed', summary: 'Removed module m1 from cv_1.' }),
    )
    expect(removed.countermeasure).toContain('sourcing and electrical gates')
  })

  it('records a confirmed debug case as a debug trace with evidence', () => {
    const debugCase = {
      id: 'dbg_1',
      symptom: 'USB 供电不稳',
      reportedAt: '2026-12-03T00:00:00.000Z',
      status: 'confirmed',
      candidateCardIds: ['dc_power', 'dc_mcu'],
      suggestions: [
        {
          id: 'dsg_1',
          cardId: 'dc_power',
          title: '量测供电电压、纹波与地回路',
          detail: '在负载变化下测量输入电压。',
          expected: '电压与纹波在规格内。',
          status: 'passed',
          evidence: '示波器测得 5.02V',
        },
      ],
      resolution: 'passed' as const,
      resolvedAt: '2026-12-03T00:10:00.000Z',
      evidence: ['示波器测得 5.02V'],
    }
    const record = compressCanvasEvent(
      canvasEvent(
        { action: 'debug-confirmed', summary: '调试通过：USB 供电不稳' },
        { stage: 'debug', debugCases: [debugCase] },
      ),
    )

    expect(record.symptom).toBe('USB 供电不稳')
    expect(record.rootCause).toContain('量测供电电压')
    expect(record.countermeasure).toContain('5.02V')
    expect(record.refs).toMatchObject({
      caseId: 'dbg_1',
      field: 'debug.confirmed',
      action: 'debug-confirmed',
      stage: 'debug',
    })
    expect(record.evidence).toContain('debug:dbg_1')

    const reported = compressCanvasEvent(
      canvasEvent(
        { action: 'debug-reported', summary: '调试会话：USB 供电不稳' },
        { stage: 'debug', debugCases: [{ ...debugCase, status: 'open', suggestions: [], evidence: [] }] },
      ),
    )
    expect(reported.countermeasure).toContain('record measurements')
  })

  it('turns an executor failure into an actionable record', () => {
    const record = compressExecutorResult(executorEvent())

    expect(record?.source).toBe('executor')
    expect(record?.symptom).toContain('KICAD_MISSING')
    expect(record?.countermeasure).toContain('Install KiCad')
    expect(compressExecutorResult(executorEvent({ passed: true }))).toBeUndefined()
  })

  it('maps PlatformIO build failures to an actionable record', () => {
    const record = compressExecutorResult(
      executorEvent({
        executor: 'brokkr',
        tool: 'brokkr_firmware_build',
        library_version: 'hermod-brokkr-platformio@0.1.0',
        errors: [{ code: 'FIRMWARE_BUILD_FAILED', message: "error: unknown board 'x'" }],
      }),
    )
    expect(record?.symptom).toContain('brokkr/brokkr_firmware_build')
    expect(record?.countermeasure).toContain('brokkr_firmware_build')

    const missing = compressExecutorResult(
      executorEvent({
        executor: 'brokkr',
        tool: 'brokkr_platformio_probe',
        errors: [{ code: 'PIO_MISSING', message: 'pio not found' }],
      }),
    )
    expect(missing?.countermeasure).toContain('PlatformIO')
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

  it('captures a clarification lifecycle through the plugin handler', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kvasir-'))
    const tracePath = join(dir, 'trace.jsonl')
    const { tools, emitCanvas } = setup(tracePath)
    const resolvedNode = {
      id: 'dn_1',
      field: 'powerBudget',
      title: '补充选型阶段字段：powerBudget',
      evidence: '字段 powerBudget 缺失或为空。',
      resolution: {
        optionId: 'manual_supply',
        resolvedAt: '2026-12-03T00:01:00.000Z',
      },
    }

    emitCanvas(canvasEvent({ action: 'opened', summary: 'Opened canvas cv_1 at sourcing.' }))
    emitCanvas(canvasEvent({ action: 'revised', summary: 'Revised 1 contract field(s) on cv_1.' }))
    emitCanvas(
      canvasEvent({ action: 'module-assigned', summary: 'Placed USB-C into slot port.' }),
    )
    emitCanvas(
      canvasEvent(
        { action: 'decision-resolved', summary: 'Decision dn_1 resolved with manual_supply.' },
        { decisionNodes: [resolvedNode], revision: 3 },
      ),
    )
    emitCanvas(
      canvasEvent(
        { action: 'advance', summary: 'Gate electrical passed on cv_1.' },
        { decisionNodes: [resolvedNode], state: 'Proposed', revision: 4 },
      ),
    )

    const tool = tools.find((entry) => entry.name === 'kvasir_recent_traces')
    const exec = { signal: new AbortController().signal } as unknown as ToolRunContext
    const result = (await tool!.execute({ limit: 10 }, exec)) as RecentTracesResult

    expect(result.count).toBe(5)
    expect(result.records.every((record) => record.tier === 'B')).toBe(true)
    const answered = result.records.find((record) => record.refs.action === 'decision-resolved')
    expect(answered?.refs.field).toBe('powerBudget')
    expect(answered?.refs.optionId).toBe('manual_supply')
    expect(answered?.evidence).toContain('resolved:powerBudget=manual_supply')

    const lines = readFileSync(tracePath, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(5)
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
