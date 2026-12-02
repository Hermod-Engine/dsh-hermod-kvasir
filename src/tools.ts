import {
  defineTool,
  type ToolDefinition,
  type ValueSchemaSpec,
} from '@deepseek-ai/dsh-tools'
import type { TraceWriter } from './writer.js'

export interface KvasirToolDeps {
  writer: TraceWriter
}

const RECENT_TRACES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    passed: { type: 'boolean', required: true },
    count: { type: 'number', required: true },
    tracePath: { type: 'string', required: true },
    records: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string', required: true },
          at: { type: 'string', required: true },
          tier: { type: 'string', required: true, const: 'B' },
          source: { type: 'string', required: true, enum: ['canvas', 'executor'] },
          symptom: { type: 'string', required: true },
          rootCause: { type: 'string', required: true },
          countermeasure: { type: 'string', required: true },
          evidence: {
            type: 'array',
            required: true,
            items: { type: 'string' },
          },
          refs: { type: 'object', required: true, additionalProperties: true },
        },
      },
    },
  },
} as const satisfies ValueSchemaSpec

export function createRecentTracesTool(deps: KvasirToolDeps): ToolDefinition {
  return defineTool({
    name: 'kvasir_recent_traces',
    description:
      'Read recent B-tier Hermod reflux traces (symptom, root cause, countermeasure) captured from canvas events and executor failures.',
    parameters: {
      limit: {
        type: 'integer',
        description: 'Maximum records to return, newest last. Default 20.',
      },
    },
    output: {
      schema: RECENT_TRACES_SCHEMA,
      render(_args, value) {
        const first = value.records
          .slice(-3)
          .map((record) => record.symptom)
          .join(' | ')
        return [
          {
            type: 'text',
            text: `kvasir_recent_traces: ${value.count} B-tier record(s) at ${value.tracePath}.${first ? ` Latest: ${first}` : ''}`,
          },
        ]
      },
    },
    async execute(args) {
      const limit = args.limit ?? 20
      const records = deps.writer.recent(limit)
      return {
        passed: true,
        count: records.length,
        tracePath: deps.writer.path,
        records,
      }
    },
  })
}
