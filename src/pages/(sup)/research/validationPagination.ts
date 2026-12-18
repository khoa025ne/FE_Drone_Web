import type { ValidationListPage, ValidationPair } from '../../../api/services/validationService'

export type ValidationPane = 'runs' | 'pairs'
export type ValidationOffsets = { runOffset: number; pairOffset: number }
export type ValidationPages = ValidationListPage & ValidationOffsets

const firstOffsets: ValidationOffsets = { runOffset: 0, pairOffset: 0 }

export const validationPairKey = (pair: ValidationPair) => JSON.stringify([
  pair.sampleId, pair.roadSectionVersionId, pair.measurementType,
  pair.unit, pair.derivedUnit, pair.groundTruthId, pair.derivedMeasurementId,
])

export function validationPairStatus(pair: ValidationPair) {
  if (!pair.groundTruthId || !pair.derivedMeasurementId) return 'Thiếu cặp'
  if (!pair.sampleId || !pair.roadSectionVersionId || !pair.measurementType || !pair.unit || !pair.derivedUnit) {
    return 'Thiếu thông tin đối soát'
  }
  return pair.unit === pair.derivedUnit ? 'Cùng đơn vị' : 'Khác đơn vị'
}

function appendDistinct<T>(before: T[], incoming: T[], id: (item: T) => string) {
  return [...new Map([...before, ...incoming].map(item => [id(item), item])).values()]
}

export function nextValidationPage(state: ValidationPages | null, pane: ValidationPane | null): ValidationOffsets | null {
  if (!pane) return firstOffsets
  if (!state) return null
  if (pane === 'runs' && state.nextRunOffset !== null) {
    return { runOffset: state.nextRunOffset, pairOffset: state.pairOffset }
  }
  if (pane === 'pairs' && state.nextPairOffset !== null) {
    return { runOffset: state.runOffset, pairOffset: state.nextPairOffset }
  }
  return null
}

export function mergeValidationPage(
  before: ValidationPages | null,
  page: ValidationListPage,
  offsets: ValidationOffsets,
  pane: ValidationPane | null,
): ValidationPages {
  if (!before || !pane) return {
    ...page, ...offsets,
    runs: appendDistinct([], page.runs, run => run.runId),
    pairs: appendDistinct([], page.pairs, validationPairKey),
  }
  if (pane === 'runs') return {
    ...before, ...offsets,
    runs: appendDistinct(before.runs, page.runs, run => run.runId),
    nextRunOffset: page.nextRunOffset,
  }
  return {
    ...before, ...offsets,
    pairs: appendDistinct(before.pairs, page.pairs, validationPairKey),
    nextPairOffset: page.nextPairOffset,
  }
}

