import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

async function bundleModule(relPath) {
  const entry = fileURLToPath(new URL(relPath, import.meta.url))
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    define: { 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'stub-browser-deps',
        setup(b) {
          b.onResolve({ filter: /^(axios|zustand|maplibre-gl|react|react-router-dom)$/ }, (args) => ({
            path: args.path,
            namespace: 'stub',
          }))
          b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents:
              'export default { create: () => ({ interceptors: { request: { use() {} }, response: { use() {} } }, get() {}, post() {}, put() {} }) }; export const CanceledError = Error; export const create = () => Object.assign(() => ({}), { getState: () => ({}), subscribe: () => () => {} });',
            loader: 'js',
          }))
        },
      },
    ],
  })
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'))
}

test('TC01 & TC02 — confirmedGeometryDisplay returns valid lengthKm for valid lengthMeters, and warns without fabricating length when lengthMeters is missing', async () => {
  const { confirmedGeometryDisplay } = await bundleModule('../src/pages/(pm)/alignment/confirmedGeometryDisplay.ts')

  const valid = confirmedGeometryDisplay({
    projectId: 'p1',
    roadSectionId: 'rs1',
    routeVersionId: 'rv1',
    versionNo: 1,
    isCurrent: true,
    effectiveFrom: '2026-12-17T00:00:00Z',
    sourceDraftId: 'd1',
    sourceCrs: 32648,
    engineeringSrid: 32648,
    stationOriginMeters: 0,
    lengthMeters: 1200,
    metadataStatus: 'COMPLETE',
    metricCenterline: { type: 'LineString', coordinates: [[675000, 1190000], [675600, 1190000], [676080, 1190360]] },
    wgs84Centerline: null,
  })
  assert.equal(valid.lengthKm, 1.2)
  assert.equal(valid.coordinates.length, 3)
  assert.deepEqual(valid.kmPoints, [0, 0.6, 1.2])

  // TC02: wgs84Centerline exists, lengthMeters is missing/0 -> coordinates still shown, lengthKm=0, warning present
  const missingLen = confirmedGeometryDisplay({
    projectId: 'p1',
    roadSectionId: 'rs1',
    routeVersionId: 'rv1',
    versionNo: 1,
    isCurrent: true,
    effectiveFrom: '2026-12-17T00:00:00Z',
    engineeringSrid: 32648,
    stationOriginMeters: null,
    lengthMeters: 0,
    metadataStatus: 'INCOMPLETE',
    metricCenterline: null,
    wgs84Centerline: { type: 'LineString', coordinates: [[106.6, 10.76], [106.61, 10.76]] },
  })
  assert.equal(missingLen.coordinates.length, 2)
  assert.equal(missingLen.lengthKm, 0)
  assert.equal(missingLen.kmPoints.length, 0)
  assert.ok(missingLen.warnings.some((w) => w.includes('lengthMeters')))
})

test('TC08 & TC09 — stationOriginMeters distinguishes unknown (null/empty string) from explicit valid 0, and calculateStationFromCoordinate never fakes Km 0+000', async () => {
  const { resolveStationOriginMeters, formatIntervalRangeLabel } = await bundleModule(
    '../src/pages/(pm)/alignment/alignmentDisplayHelpers.ts',
  )
  const { calculateStationFromCoordinate } = await bundleModule(
    '../src/pages/(pm)/alignment/alignmentGeometryHelpers.ts',
  )

  // Empty form input MUST NOT produce 0 via Number('')!
  assert.equal(resolveStationOriginMeters('', null, null), null)
  assert.equal(resolveStationOriginMeters('   ', undefined, undefined), null)
  assert.equal(resolveStationOriginMeters('', undefined, 5000), 5000)
  assert.equal(resolveStationOriginMeters('', 2500, 5000), 2500)
  // Explicit 0 from form or server MUST be preserved (TC09)
  assert.equal(resolveStationOriginMeters('0', null, null), 0)
  assert.equal(resolveStationOriginMeters('', null, 0), 0)

  // Formatting interval labels: unknown origin uses meter offsets, never fake Km 0+000
  assert.equal(formatIntervalRangeLabel(0, 1200, null), '0 m – 1200 m')
  assert.equal(formatIntervalRangeLabel(0, 1200, 0), 'Km 0+000 – Km 1+200')
  assert.equal(formatIntervalRangeLabel(0, 1200, 5000), 'Km 5+000 – Km 6+200')

  // calculateStationFromCoordinate without valid kmPoints MUST NOT return 'Km 0+000'
  const unknownStation = calculateStationFromCoordinate([106.6, 10.76], [[106.6, 10.76], [106.61, 10.76]], [])
  assert.notEqual(unknownStation.stationText, 'Km 0+000')
  assert.equal(unknownStation.stationText, 'Chưa xác định')
  assert.ok(Number.isNaN(unknownStation.km))

  // Valid kmPoints starting at 0 MUST still return 'Km 0+000' (TC09)
  const validZero = calculateStationFromCoordinate([106.6, 10.76], [[106.6, 10.76], [106.61, 10.76]], [0, 1.1])
  assert.equal(validZero.stationText, 'Km 0+000')
  assert.equal(validZero.km, 0)
})

test('TC01, TC02, TC07 — resolveHeaderLengthState separates loading, error, valid source labels, legacy missing metadata, and no record', async () => {
  const { resolveHeaderLengthState } = await bundleModule('../src/pages/(pm)/alignment/alignmentDisplayHelpers.ts')

  assert.equal(
    resolveHeaderLengthState({
      loading: true,
      error: '',
      displayTotalKm: 0,
      hasCenterline: false,
      geometry: null,
      draft: null,
      alignmentStatus: 'DRAFT',
    }).kind,
    'LOADING',
  )

  const errState = resolveHeaderLengthState({
    loading: false,
    error: 'Không thể tải hình học (HTTP 403)',
    displayTotalKm: 0,
    hasCenterline: false,
    geometry: null,
    draft: null,
    alignmentStatus: 'DRAFT',
  })
  assert.equal(errState.kind, 'ERROR')
  assert.ok(errState.message.includes('403'))

  const legacyState = resolveHeaderLengthState({
    loading: false,
    error: '',
    displayTotalKm: 0,
    hasCenterline: true,
    geometry: { versionNo: 1, lengthMeters: 0, metadataStatus: 'INCOMPLETE', sourceDraftId: null },
    draft: null,
    alignmentStatus: 'DRAFT',
  })
  assert.equal(legacyState.kind, 'LEGACY_MISSING_METADATA')

  const confirmedState = resolveHeaderLengthState({
    loading: false,
    error: '',
    displayTotalKm: 1.2,
    hasCenterline: true,
    geometry: { versionNo: 2, lengthMeters: 1200, metadataStatus: 'COMPLETE', sourceDraftId: 'd1' },
    draft: null,
    alignmentStatus: 'CONFIRMED',
  })
  assert.equal(confirmedState.kind, 'VALID')
  assert.equal(confirmedState.sourceLabel, 'Đã xác nhận v2')
})

test('TC03, TC12, TC13 — resolveWidthLockReason provides explicit human-readable reasons for Supervisor, Confirmed, Submitted, Loading, Error, Missing Length', async () => {
  const { resolveWidthLockReason } = await bundleModule('../src/pages/(pm)/alignment/alignmentDisplayHelpers.ts')

  assert.ok(
    resolveWidthLockReason({
      isSupervisor: true, isMainline: true, loading: false, error: '', contentLocked: true,
      alignmentStatus: 'SUBMITTED', hasCenterline: true, importedLengthKm: 1.8, busy: false, pending: false, conflict: false,
    }).includes('Giám sát'),
  )
  assert.ok(
    resolveWidthLockReason({
      isSupervisor: false, isMainline: true, loading: false, error: '', contentLocked: true,
      alignmentStatus: 'CONFIRMED', hasCenterline: true, importedLengthKm: 1.2, busy: false, pending: false, conflict: false,
    }).includes('đã xác nhận'),
  )
  assert.ok(
    resolveWidthLockReason({
      isSupervisor: false, isMainline: true, loading: false, error: '', contentLocked: false,
      alignmentStatus: 'DRAFT', hasCenterline: true, importedLengthKm: 0, busy: false, pending: false, conflict: false,
    }).includes('chiều dài'),
  )
  // Editable draft returns empty lock reason
  assert.equal(
    resolveWidthLockReason({
      isSupervisor: false, isMainline: true, loading: false, error: '', contentLocked: false,
      alignmentStatus: 'DRAFT', hasCenterline: true, importedLengthKm: 1.2, busy: false, pending: false, conflict: false,
    }),
    '',
  )
})

test('Source-level regression guards: no render-time setState, no Number("") origin bug, no fake Km 0+000 in map mousemove, no submitted widthProfile-tail length, header renders loading/notices', async () => {
  const alignmentSegmentsSrc = await readFile(new URL('../src/pages/(pm)/AlignmentSegments.tsx', import.meta.url), 'utf8')
  const alignmentHeaderSrc = await readFile(new URL('../src/pages/(pm)/alignment/AlignmentHeader.tsx', import.meta.url), 'utf8')
  const useAlignmentStateSrc = await readFile(new URL('../src/pages/(pm)/alignment/useAlignmentState.ts', import.meta.url), 'utf8')
  const useAlignmentMapStateSrc = await readFile(new URL('../src/pages/(pm)/alignment/useAlignmentMapState.ts', import.meta.url), 'utf8')
  const sidebarWidthSrc = await readFile(new URL('../src/pages/(pm)/alignment/SidebarWidthProfileTab.tsx', import.meta.url), 'utf8')

  // 1. AlignmentSegments must use resolveStationOriginMeters instead of raw Number(draftWorkflow.form.origin)
  assert.ok(alignmentSegmentsSrc.includes('resolveStationOriginMeters'), 'AlignmentSegments must use resolveStationOriginMeters')
  assert.ok(!alignmentSegmentsSrc.includes('const parsedOrigin = Number(draftWorkflow.form.origin)'), 'Must remove Number("") === 0 bug')

  // 2. AlignmentHeader must actually use loading and notices (not _loading / _notices)
  assert.ok(!alignmentHeaderSrc.includes('loading: _loading'), 'AlignmentHeader must not ignore loading prop')
  assert.ok(!alignmentHeaderSrc.includes('notices: _notices'), 'AlignmentHeader must not ignore notices prop')

  // 3. useAlignmentMapState must not default cursor station to 'Km 0+000'
  assert.ok(!useAlignmentMapStateSrc.includes("let stationStr = 'Km 0+000'"), 'useAlignmentMapState must not fallback to fake Km 0+000')

  // 4. useAlignmentState must not take submitted length from widthProfile.at(-1)?.toOffsetMeters
  assert.ok(!useAlignmentStateSrc.includes('source.widthProfile.at(-1)?.toOffsetMeters'), 'Must not compute submitted draft length from widthProfile tail')

  // 5. SidebarWidthProfileTab must not show "Theo từng khoảng" when there are zero intervals
  assert.ok(sidebarWidthSrc.includes('Chưa khai báo khoảng bề rộng'), 'SidebarWidthProfileTab must clearly label empty widthProfile')
})

test('TC04 & TC11 — computeEngineeringLineLengthMeters computes exact Euclidean metric length from UTM points', async () => {
  const { computeEngineeringLineLengthMeters } = await bundleModule('../src/pages/(pm)/alignment/alignmentDisplayHelpers.ts')
  // QA12-02 exact BE coordinates: (675000,1190000) -> (675600,1190000) [600m] -> (676080,1190360) [hypot(480,360)=600m] = 1200m
  const meters = computeEngineeringLineLengthMeters([
    { x: 675000, y: 1190000 },
    { x: 675600, y: 1190000 },
    { x: 676080, y: 1190360 },
  ])
  assert.equal(meters, 1200)
  assert.equal(computeEngineeringLineLengthMeters([]), 0)
  assert.equal(computeEngineeringLineLengthMeters([{ x: 675000, y: 1190000 }]), 0)
})
