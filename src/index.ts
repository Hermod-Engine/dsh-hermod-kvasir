/**
 * Hermod Kvasir: event reflux and B-tier distillation.
 *
 * It observes canvas and executor events and records compact triage tuples.
 * It never mutates a canvas or promotes knowledge; Mimir owns promotion.
 */

import type { Context } from '@deepseek-ai/cordis'
import './events.js'
import { Config } from './config.js'
import { compressCanvasEvent, compressExecutorResult } from './records.js'
import { createRecentTracesTool } from './tools.js'
import { TraceWriter } from './writer.js'

export const name = 'hermod-kvasir'
export const inject = ['tools']

export { Config }

export { compressCanvasEvent, compressExecutorResult } from './records.js'
export type { KvasirRecord } from './records.js'
export { TraceWriter } from './writer.js'
export type { TraceWriterOptions } from './writer.js'
export { createRecentTracesTool } from './tools.js'
export type { KvasirToolDeps } from './tools.js'
export type {
  CanvasEventPayload,
  ExecutorResultPayload,
  JsonValue,
} from './events.js'

export function apply(ctx: Context, config: Config): void {
  const writer = new TraceWriter({
    tracePath: config.tracePath,
    maxRecords: config.maxRecords,
    onError: (error) => ctx.logger(name).warn('trace write failed: %s', String(error)),
  })

  ctx.on('hermod/canvas-event', (event) => {
    writer.record(compressCanvasEvent(event))
  })

  ctx.on('hermod/executor-result', (event) => {
    if (!event.passed || config.recordPassingResults) {
      const record = compressExecutorResult(event)
      if (record) writer.record(record)
    }
  })

  ctx.tools.register(createRecentTracesTool({ writer }))

  ctx.logger(name).info(
    'recording B-tier reflux to %s (maxRecords=%s)',
    writer.path,
    config.maxRecords,
  )
}
