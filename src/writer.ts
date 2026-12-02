import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { KvasirRecord } from './records.js'

export interface TraceWriterOptions {
  tracePath: string
  maxRecords: number
  onError?: (error: unknown) => void
}

/**
 * Append-only JSONL writer with a bounded in-memory ring. Writes are
 * synchronous and self-contained, so no file handle survives the plugin
 * lifecycle; a failed write never breaks the tool pipeline.
 */
export class TraceWriter {
  readonly #path: string
  readonly #maxRecords: number
  readonly #onError: ((error: unknown) => void) | undefined
  readonly #records: KvasirRecord[] = []

  constructor(options: TraceWriterOptions) {
    this.#path = resolve(options.tracePath)
    this.#maxRecords = Math.max(1, Math.floor(options.maxRecords))
    this.#onError = options.onError
    mkdirSync(dirname(this.#path), { recursive: true })
  }

  get path(): string {
    return this.#path
  }

  record(record: KvasirRecord): void {
    this.#records.push(record)
    if (this.#records.length > this.#maxRecords) {
      this.#records.splice(0, this.#records.length - this.#maxRecords)
    }
    try {
      appendFileSync(this.#path, `${JSON.stringify(record)}\n`, 'utf8')
    } catch (error) {
      this.#onError?.(error)
    }
  }

  /** Most recent records in chronological order. */
  recent(limit: number): KvasirRecord[] {
    const count = Math.max(1, Math.min(Math.floor(limit), this.#records.length))
    if (this.#records.length === 0) return []
    return structuredClone(this.#records.slice(-count))
  }

  count(): number {
    return this.#records.length
  }
}
