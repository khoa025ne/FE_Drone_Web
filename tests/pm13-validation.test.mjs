import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const source = await readFile(new URL('../src/pages/(sup)/research/validationPagination.ts', import.meta.url), 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'esm' })
const { nextValidationPage, mergeValidationPage, validationPairStatus } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

const run = runId => ({ runId })
const pair = (sampleId, extra = {}) => ({
  sampleId, groundTruthId: 'ground', derivedMeasurementId: 'derived',
  roadSectionVersionId: 'section-version', measurementType: 'DEPTH', unit: 'mm', derivedUnit: 'mm', ...extra,
})

test('RPT-09 loads one pane at a time and preserves the other pane and its cursor', () => {
  const first = nextValidationPage(null, null)
  assert.deepEqual(first, { runOffset: 0, pairOffset: 0 })
  let state = mergeValidationPage(null, {
    runs: [run('run-a')], pairs: [pair('sample-a')], nextRunOffset: 25, nextPairOffset: 25,
  }, first, null)

  const advanceRuns = nextValidationPage(state, 'runs')
  assert.deepEqual(advanceRuns, { runOffset: 25, pairOffset: 0 })
  state = mergeValidationPage(state, {
    runs: [run('run-a'), run('run-b')], pairs: [pair('ignored')], nextRunOffset: null, nextPairOffset: null,
  }, advanceRuns, 'runs')
  assert.deepEqual(state.runs.map(row => row.runId), ['run-a', 'run-b'])
  assert.deepEqual(state.pairs.map(row => row.sampleId), ['sample-a'])
  assert.equal(nextValidationPage(state, 'runs'), null)

  const advancePairs = nextValidationPage(state, 'pairs')
  assert.deepEqual(advancePairs, { runOffset: 25, pairOffset: 25 })
  state = mergeValidationPage(state, {
    runs: [run('ignored')], pairs: [pair('sample-a'), pair('sample-b')], nextRunOffset: 50, nextPairOffset: null,
  }, advancePairs, 'pairs')
  assert.deepEqual(state.runs.map(row => row.runId), ['run-a', 'run-b'])
  assert.deepEqual(state.pairs.map(row => row.sampleId), ['sample-a', 'sample-b'])
  assert.equal(nextValidationPage(state, 'runs'), null)
  assert.equal(nextValidationPage(state, 'pairs'), null)
})

test('RPT-09 retains distinct versions and distinguishes missing or incompatible comparisons', () => {
  const a = pair('sample')
  const b = pair('sample', { roadSectionVersionId: 'new-version' })
  const c = pair('sample', { measurementType: 'WIDTH' })
  assert.equal(mergeValidationPage(null, {
    runs: [], pairs: [a, b, c, a], nextRunOffset: null, nextPairOffset: null,
  }, { runOffset: 0, pairOffset: 0 }, null).pairs.length, 3)
  assert.equal(validationPairStatus(a), 'Cùng đơn vị')
  assert.equal(validationPairStatus(pair('sample', { derivedMeasurementId: null })), 'Thiếu cặp')
  assert.equal(validationPairStatus(pair('sample', { derivedUnit: null })), 'Thiếu thông tin đối soát')
  assert.equal(validationPairStatus(pair('sample', { derivedUnit: 'cm' })), 'Khác đơn vị')
})

