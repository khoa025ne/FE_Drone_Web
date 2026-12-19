import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('Wave UI-01: DefectRecordsPage uses [background:var(--cta-bg)] and CitizenTriageChildRow uses semantic tokens', async () => {
  const defectSrc = await readFile(new URL('../src/pages/(pm)/DefectRecordsPage.tsx', import.meta.url), 'utf8')
  const childRowSrc = await readFile(new URL('../src/pages/(pm)/ai-review/CitizenTriageChildRow.tsx', import.meta.url), 'utf8')

  assert.ok(!defectSrc.includes('bg-[var(--cta-bg)]'), 'DefectRecordsPage must not use bg-[var(--cta-bg)]')
  assert.ok(defectSrc.includes('[background:var(--cta-bg)]'), 'DefectRecordsPage must use [background:var(--cta-bg)]')

  assert.ok(!childRowSrc.includes('bg-white'), 'CitizenTriageChildRow must use semantic theme tokens')
  assert.ok(!childRowSrc.includes('text-slate-900'), 'CitizenTriageChildRow must not hardcode text-slate-900')
})

test('Wave UI-03: PM Drone Workspace provides direct access to Lịch bay, Quản lý đợt bay, and Kết quả AI phát hiện', async () => {
  const navSrc = await readFile(new URL('../src/config/navigationCore.ts', import.meta.url), 'utf8')
  const surveySrc = await readFile(new URL('../src/pages/(pm)/SurveyRequests.tsx', import.meta.url), 'utf8')
  const aiResSrc = await readFile(new URL('../src/pages/(pm)/surveys/DroneAiResultsWorkspace.tsx', import.meta.url), 'utf8')

  assert.ok(navSrc.includes('/pm/surveys?flightSource=records'), 'PM nav must link directly to Lịch bay')
  assert.ok(navSrc.includes('/pm/surveys?flightSource=missions'), 'PM nav must link directly to Quản lý đợt bay')
  assert.ok(navSrc.includes('/pm/surveys?flightSource=ai-results'), 'PM nav must link directly to Kết quả AI phát hiện')
  assert.ok(surveySrc.includes("explicitSource === 'ai-results'"), 'SurveyRequests must route ai-results tab')
  assert.ok(aiResSrc.includes('DroneWorkspaceTabs'), 'DroneAiResultsWorkspace must render shared workspace tabs')
})

test('Wave UI-04: Alignment removes point-picking toolbar and click-to-add-vertex listener while keeping coordinates & ruler', async () => {
  const mapSrc = await readFile(new URL('../src/pages/(pm)/alignment/AlignmentMap.tsx', import.meta.url), 'utf8')
  const mapStateSrc = await readFile(new URL('../src/pages/(pm)/alignment/useAlignmentMapState.ts', import.meta.url), 'utf8')

  assert.ok(!mapSrc.includes('Chế độ chấm điểm tim tuyến nhánh'), 'AlignmentMap must not render point-picking floating toolbar')
  assert.ok(!mapStateSrc.includes('Đã chấm điểm #'), 'useAlignmentMapState must not silently add vertices on map click')
  assert.ok(mapStateSrc.includes('if (rulerActive)'), 'Ruler tool must remain active')
})
