import { randomUUID } from 'node:crypto'
import type {
  CanvasEventDebugCase,
  CanvasEventPayload,
  CanvasEventRiskHotspot,
  ExecutorResultPayload,
} from './events.js'

/** B-tier reflux record: the raw material Mimir later promotes. */
export interface KvasirRecord {
  id: string
  at: string
  tier: 'B'
  source: 'canvas' | 'executor'
  symptom: string
  rootCause: string
  countermeasure: string
  evidence: string[]
  refs: Record<string, string>
}

function newRecord(
  source: KvasirRecord['source'],
  at: string,
  fields: Omit<KvasirRecord, 'id' | 'at' | 'tier' | 'source'>,
): KvasirRecord {
  return {
    id: `kv_${randomUUID()}`,
    at,
    tier: 'B',
    source,
    ...fields,
  }
}

const HOTSPOT_RANK: Record<string, number> = {
  Critical: 3,
  Warning: 2,
  Info: 1,
}

function topHotspot(
  hotspots: CanvasEventRiskHotspot[],
): CanvasEventRiskHotspot | undefined {
  return [...hotspots].sort(
    (left, right) => (HOTSPOT_RANK[right.level] ?? 0) - (HOTSPOT_RANK[left.level] ?? 0),
  )[0]
}

function hotspotCountermeasure(hotspot: CanvasEventRiskHotspot): string {
  return hotspot.target.kind === 'decision-node'
    ? `Resolve decision ${hotspot.target.nodeId} and re-run the stage gate.`
    : `Revise contract field ${hotspot.target.path} and re-run the stage gate.`
}

function debugCaseOf(
  event: CanvasEventPayload,
  confirmed: boolean,
): CanvasEventDebugCase | undefined {
  const cases = event.canvas.debugCases ?? []
  if (confirmed) {
    return [...cases]
      .reverse()
      .find((entry) => entry.status === 'confirmed' && entry.resolution === 'passed')
  }
  return [...cases].reverse()[0]
}

/** Compress a canvas event into one triage record. */
export function compressCanvasEvent(event: CanvasEventPayload): KvasirRecord {
  const { canvas } = event
  const unresolved = canvas.decisionNodes.filter((node) => node.resolution === undefined)
  const resolved = [...canvas.decisionNodes]
    .reverse()
    .find((node) => node.resolution !== undefined)

  let symptom = event.summary
  let rootCause = `Canvas ${canvas.id} is ${canvas.state} at revision ${canvas.revision}.`
  let countermeasure = 'Review the canvas and re-run the stage gate.'

  if (event.action === 'advance' && unresolved.length > 0) {
    const fields = unresolved.map((node) => node.field)
    symptom = `Gate blocked on canvas ${canvas.id}: ${unresolved.length} unresolved decision(s).`
    rootCause = `Missing contract fields: ${fields.join(', ')}.`
    countermeasure = `Answer ${unresolved.map((node) => node.id).join(', ')} with hermod_resolve_decision, then rerun hermod_advance_stage.`
  } else if (event.action === 'advance') {
    const hotspot = topHotspot(canvas.riskHotspots)
    if (hotspot !== undefined) {
      symptom = event.summary
      rootCause = `${hotspot.level}: ${hotspot.reason}`
      countermeasure = hotspotCountermeasure(hotspot)
    }
  } else if (event.action === 'decision-resolved') {
    const chosen =
      resolved?.resolution?.optionId ??
      resolved?.resolution?.freeText ??
      (resolved?.resolution?.fieldValue === undefined
        ? undefined
        : JSON.stringify(resolved.resolution.fieldValue))
    symptom = `Decision ${resolved?.id ?? 'unknown'} answered on canvas ${canvas.id}: ${chosen ?? 'field value'}.`
    rootCause = resolved?.evidence ?? event.summary
    countermeasure = resolved
      ? `Re-run the stage gate to validate field ${resolved.field}.`
      : 'Re-run the stage gate.'
  } else if (event.action === 'hotspot-marked') {
    const latest = canvas.riskHotspots[canvas.riskHotspots.length - 1]
    rootCause = latest === undefined ? event.summary : `${latest.level}: ${latest.reason}`
    countermeasure =
      latest === undefined
        ? 'Review the canvas hotspots and re-run the stage gate.'
        : hotspotCountermeasure(latest)
  } else if (event.action === 'revised') {
    rootCause = `A contract revision on canvas ${canvas.id} moved it to ${canvas.state} at revision ${canvas.revision}.`
    countermeasure = 'Review the contract diff and re-run the affected stage gate.'
  } else if (event.action === 'module-assigned') {
    rootCause = `The sourcing graph changed on canvas ${canvas.id} at revision ${canvas.revision}.`
    countermeasure = 'Re-run the sourcing and electrical gates for the affected modules.'
  } else if (event.action === 'module-removed') {
    rootCause = `A module was removed from canvas ${canvas.id} at revision ${canvas.revision}.`
    countermeasure = 'Re-run the sourcing and electrical gates for the affected modules.'
  } else if (event.action === 'debug-reported') {
    const debug = debugCaseOf(event, false)
    symptom = debug === undefined ? event.summary : `Debug symptom: ${debug.symptom}`
    rootCause =
      debug === undefined
        ? event.summary
        : `Localized to ${debug.candidateCardIds.length} candidate card(s).`
    countermeasure =
      'Walk the card suggestions, record measurements, and confirm only with evidence.'
  } else if (event.action === 'debug-confirmed') {
    const debug = debugCaseOf(event, true)
    symptom = debug === undefined ? event.summary : debug.symptom
    const passed = debug?.suggestions.filter((entry) => entry.status === 'passed') ?? []
    rootCause =
      passed.length === 0
        ? 'Engineer confirmed the debug case passed.'
        : passed.map((entry) => entry.title).join('; ')
    countermeasure =
      debug === undefined || debug.evidence.length === 0
        ? 'Record the fix and re-run the affected gate.'
        : debug.evidence.join(' / ')
  } else if (event.action === 'accepted') {
    symptom = `Canvas ${canvas.id} accepted.`
    rootCause = 'The contract passed the stage gate and review accepted the decisions.'
    countermeasure = `Proceed to the next stage from canvas ${canvas.id}.`
  } else if (event.action === 'rejected') {
    symptom = `Canvas ${canvas.id} rejected.`
    rootCause = 'Review rejected the proposed design.'
    countermeasure = 'Reopen the canvas, revise the decision nodes, and re-run the gate.'
  }

  const resolution = resolved?.resolution
  const chosen =
    resolution?.optionId ??
    resolution?.freeText ??
    (resolution?.fieldValue === undefined ? undefined : JSON.stringify(resolution.fieldValue))

  const evidence = [
    event.summary,
    `state=${canvas.state}`,
    `revision=${canvas.revision}`,
    ...(resolved === undefined
      ? []
      : [`resolved:${resolved.field}${chosen === undefined ? '' : `=${chosen}`}`]),
    ...(debugCaseOf(event, event.action === 'debug-confirmed') === undefined
      ? []
      : [`debug:${debugCaseOf(event, event.action === 'debug-confirmed')!.id}`]),
    ...unresolved.slice(0, 5).map((node) => `unresolved:${node.field}`),
    ...canvas.riskHotspots.slice(0, 5).map((hotspot) => `${hotspot.level}: ${hotspot.reason}`),
  ]

  return newRecord('canvas', event.at, {
    symptom,
    rootCause,
    countermeasure,
    evidence,
    refs: {
      canvasId: canvas.id,
      action: event.action,
      stage: canvas.stage,
      state: canvas.state,
      ...(resolved === undefined
        ? {}
        : {
            nodeId: resolved.id,
            field: resolved.field,
            ...(resolution?.optionId === undefined ? {} : { optionId: resolution.optionId }),
            ...(resolution?.freeText === undefined ? {} : { freeText: resolution.freeText }),
            ...(event.action === 'decision-resolved' &&
            resolved.recommendedOptionId !== undefined
              ? {
                  recommendedOptionId: resolved.recommendedOptionId,
                  ...(resolved.recommendationTier === undefined
                    ? {}
                    : { recommendationTier: resolved.recommendationTier }),
                }
              : {}),
          }),
      ...(debugCaseOf(event, event.action === 'debug-confirmed') === undefined
        ? {}
        : {
            caseId: debugCaseOf(event, event.action === 'debug-confirmed')!.id,
            field: 'debug.confirmed',
            candidateCardIds: debugCaseOf(event, event.action === 'debug-confirmed')!.candidateCardIds.join(','),
            ...(event.action === 'debug-confirmed'
              ? { action: 'debug-confirmed', stage: 'debug' }
              : {}),
          }),
    },
  })
}

const COUNTERMEASURES: Record<string, string> = {
  KICAD_MISSING: 'Install KiCad (kicad-cli) or use a non-KiCad fallback, then retry.',
  KICAD_EXPORT_FAILED: 'Inspect the kicad-cli stderr, fix the board/project, and retry the export.',
  ERC_ERROR: 'Fix the electrical rule violation in the schematic and rerun thor_run_erc.',
  ERC_FAILED: 'Inspect the kicad-cli stderr, fix the schematic, and rerun thor_run_erc.',
  DRC_ERROR: 'Fix the PCB rule violation (clearance, shorting, mask) and rerun thor_run_drc.',
  DRC_FAILED: 'Inspect the kicad-cli stderr, fix the board, and rerun thor_run_drc.',
  DRC_UNCONNECTED: 'Route or connect the unconnected items and rerun thor_run_drc.',
  DRC_SCHEMATIC_PARITY: 'Synchronize the PCB with the schematic and rerun thor_run_drc.',
  STRESS_LIMIT_EXCEEDED:
    'Increase section thickness, change material, or reduce the load; rerun magni_fea_check (soft constraint).',
  DEFLECTION_LIMIT_EXCEEDED:
    'Stiffen the beam or relax the deflection limit, then rerun magni_fea_check.',
  THERMAL_LIMIT_EXCEEDED:
    'Improve the thermal path (layer stack, area, conductivity) or reduce heat load; rerun magni_thermal_check.',
  FEA_INVALID_INPUT: 'Correct the beam, material, or load inputs and rerun magni_fea_check.',
  THERMAL_INVALID_INPUT: 'Correct the layer stack, area, or heat inputs and rerun magni_thermal_check.',
  PIO_MISSING:
    'Install PlatformIO Core (`python -m pip install platformio`) or set platformIoPath/PLATFORMIO_PATH, then retry brokkr_firmware_build.',
  FIRMWARE_BUILD_FAILED:
    'Fix the compiler error or platformio.ini (board/platform/env) and rerun brokkr_firmware_build.',
  BUILD_TIMEOUT:
    'Raise timeoutSeconds or simplify the build; PlatformIO was killed after the deadline.',
  PROJECT_NOT_FOUND: 'Correct projectDir to a real PlatformIO project and retry.',
  CONFIG_MISSING: 'Add platformio.ini with at least one [env:*] section and retry.',
  ENVIRONMENT_NOT_FOUND:
    'Use an environment declared in platformio.ini or add the missing [env:<name>] section.',
  INVALID_BUILD_INPUT: 'Correct the Brokkr build arguments (projectDir/environment/timeoutSeconds) and retry.',
  INVALID_PROBE_INPUT: 'Pass pioPath as a string or omit it, then retry the PlatformIO probe.',
  CADQUERY_MISSING:
    'Install CadQuery/FreeCAD for CAD-backed checks, or keep the deterministic AABB checker as the soft gate.',
  INPUT_NOT_FOUND: 'Correct the project or contract path and retry.',
  MISSING_REF: 'Add the missing reference designator and rerun thor_lint_bom.',
  DUPLICATE_REF: 'Resolve the duplicate reference designator and rerun thor_lint_bom.',
  MISSING_MPN: 'Add the missing manufacturer part number and rerun thor_lint_bom.',
  INVALID_QUANTITY: 'Set a positive integer quantity and rerun thor_lint_bom.',
  OUT_OF_ENCLOSURE: 'Move the component inside the enclosure interior and rerun the interference check.',
  ENCLOSURE_OVERLAP: 'Move the component away from the enclosure obstacle and rerun the interference check.',
  COMPONENT_OVERLAP: 'Separate the overlapping components and rerun the interference check.',
  CLEARANCE_VIOLATION: 'Increase spacing to satisfy the declared clearance and rerun the interference check.',
  INVALID_GEOMETRY: 'Provide valid [x, y, z] min/max boxes and retry.',
  SPAWN_ERROR: 'Verify the configured Python interpreter exists and is executable.',
  TIMEOUT: 'Reduce script work or raise timeoutMs, then retry.',
  NON_JSON_OUTPUT: 'Fix the script so stdout contains exactly one JSON object.',
}

/** Compress a failed executor result; successful results are ignored. */
export function compressExecutorResult(
  event: ExecutorResultPayload,
): KvasirRecord | undefined {
  if (event.passed) return undefined

  const codes = event.errors.map((error) => error.code)
  const primaryCode = codes[0] ?? 'UNKNOWN_ERROR'
  const primaryMessage =
    event.errors[0]?.message ?? 'Executor reported failure without an error message.'

  return newRecord('executor', event.at, {
    symptom: `${event.executor}/${event.tool} failed: ${codes.length > 0 ? codes.join(', ') : primaryCode}.`,
    rootCause: primaryMessage,
    countermeasure:
      COUNTERMEASURES[primaryCode] ??
      `Address ${primaryCode} and retry ${event.tool}.`,
    evidence: [
      ...event.errors.slice(0, 5).map((error) => `${error.code}: ${error.message}`),
      ...event.evidence.slice(0, 3).map((item) => `${item.kind}: ${item.detail}`),
    ],
    refs: {
      executor: event.executor,
      tool: event.tool,
      library_version: event.library_version,
    },
  })
}
