import { join } from 'node:path'
import Schema from '@deepseek-ai/schemastery'

export interface Config {
  /** JSONL file receiving B-tier traces. */
  tracePath: string
  /** In-memory ring size exposed by kvasir_recent_traces. */
  maxRecords: number
  /** Also record successful executor results (default: failures only). */
  recordPassingResults: boolean
}

const DEFAULT_TRACE_PATH = join(
  process.env.DSH_HOME ?? '.hermod',
  'kvasir-traces.jsonl',
)

export const Config: Schema<Config> = Schema.object({
  tracePath: Schema.string().default(DEFAULT_TRACE_PATH),
  maxRecords: Schema.number().default(500),
  recordPassingResults: Schema.boolean().default(false),
})
