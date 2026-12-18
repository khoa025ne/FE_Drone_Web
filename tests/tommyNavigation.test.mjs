import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getNavGroupsData,
  getRouteRegistryForRole,
  resolveRouteMeta,
  getAuthorizedCommandsData,
} from '../src/config/navigationCore.ts'
import {
  planNavigationFromMessage,
  validateNavigationClick,
  verifyActionManifestAgainstRegistry,
} from '../src/features/tommy/navigationEngine.ts'

test('Tommy AI route is registered for both PM and SUPERVISOR in navigationCore', () => {
  const pmRoutes = getRouteRegistryForRole('PROJECT_MANAGER')
  const supRoutes = getRouteRegistryForRole('SUPERVISOR')

  const pmTommy = pmRoutes.find((r) => r.pattern === '/pm/tommy')
  const supTommy = supRoutes.find((r) => r.pattern === '/sup/tommy')

  assert.ok(pmTommy, '/pm/tommy must exist in PM_ROUTE_REGISTRY')
  assert.ok(supTommy, '/sup/tommy must exist in SUP_ROUTE_REGISTRY')
  assert.equal(pmTommy.isFullBleed, true)
  assert.equal(supTommy.isFullBleed, true)

  const pmNav = getNavGroupsData('PROJECT_MANAGER').find((g) => g.id === 'tommy')
  const supNav = getNavGroupsData('SUPERVISOR').find((g) => g.id === 'tommy')
  assert.equal(pmNav?.directPath, '/pm/tommy')
  assert.equal(supNav?.directPath, '/sup/tommy')

  const pmMeta = resolveRouteMeta('/pm/tommy', 'PROJECT_MANAGER')
  assert.equal(pmMeta.routeId, 'pm-tommy')
  assert.equal(pmMeta.isFullBleed, true)

  const supCmds = getAuthorizedCommandsData('SUPERVISOR')
  assert.ok(supCmds.some((c) => c.path === '/sup/tommy'))
})

test('V2 Manifest is 100% aligned with navigationCore route registry (zero drift)', () => {
  const errors = verifyActionManifestAgainstRegistry()
  assert.deepEqual(errors, [])
})

test('V2 PM "mở trang thiết kế chuyến bay" proposes clickable form_open action with safe projectId', () => {
  const res = planNavigationFromMessage('mở trang thiết kế chuyến bay', {
    role: 'PROJECT_MANAGER',
    selectedProjectId: 'proj-kenh-dong-01',
    permittedProjectIds: ['proj-kenh-dong-01'],
    scopeRevision: 2,
  })
  assert.equal(res.matched, true)
  assert.equal(res.authorized, true)
  assert.equal(res.action?.actionId, 'pm-survey-create')
  assert.equal(res.action?.path, '/pm/surveys/create?projectId=proj-kenh-dong-01')
  assert.equal(res.action?.operationType, 'form_open')
  assert.ok(res.replyText?.includes('Tạo đợt bay khảo sát'))
  assert.ok(res.replyText?.includes('Trang này chỉ mở biểu mẫu, chưa tạo đợt bay.'))
  assert.ok(!res.replyText?.includes('/pm/surveys/create'), 'Must not leak raw URL in text')
  assert.ok(!res.replyText?.includes('UNVERIFIED_FE_ROUTE'))
  assert.ok(!res.replyText?.includes('PROJECT_MANAGER'))
  assert.ok(res.replyParts?.some((p) => p.type === 'action_link' && p.actionId === 'pm-survey-create'))
})

test('V2 "xem danh sách đợt bay" routes by role (PM -> /pm/surveys, SUP -> /sup/surveys)', () => {
  const pmRes = planNavigationFromMessage('xem danh sách đợt bay', { role: 'PROJECT_MANAGER' })
  assert.equal(pmRes.matched, true)
  assert.equal(pmRes.authorized, true)
  assert.equal(pmRes.action?.path, '/pm/surveys')

  const supRes = planNavigationFromMessage('xem danh sách đợt bay', { role: 'SUPERVISOR' })
  assert.equal(supRes.matched, true)
  assert.equal(supRes.authorized, true)
  assert.equal(supRes.action?.path, '/sup/surveys')
})

test('V2 "quản lý thiết bị bay" allowed for SUP (/sup/drones) and honestly refused for PM', () => {
  const supRes = planNavigationFromMessage('mở trang quản lý thiết bị bay', { role: 'SUPERVISOR' })
  assert.equal(supRes.matched, true)
  assert.equal(supRes.authorized, true)
  assert.equal(supRes.action?.path, '/sup/drones')

  const pmRes = planNavigationFromMessage('mở trang quản lý thiết bị bay', { role: 'PROJECT_MANAGER' })
  assert.equal(pmRes.matched, true)
  assert.equal(pmRes.authorized, false)
  assert.equal(pmRes.action, undefined)
})

test('V2 SUP asking to create flight is honestly refused with optional list alternative', () => {
  const supRes = planNavigationFromMessage('mở trang thiết kế chuyến bay', { role: 'SUPERVISOR' })
  assert.equal(supRes.matched, true)
  assert.equal(supRes.authorized, false)
  assert.equal(supRes.action, undefined)
  assert.equal(supRes.alternativeAction?.actionId, 'sup-surveys')
  assert.equal(supRes.alternativeAction?.path, '/sup/surveys')
})

test('V2 distinguishes status "lỗi mở", negation "đừng mở", how-to "cách mở", quotes, and weak words', () => {
  const nonNavCases = [
    'dự án hiện có bao nhiêu lỗi mở?',
    'kiểm tra các vấn đề đang mở ở Kênh Đông',
    'đừng mở trang danh mục dự án',
    'không mở báo cáo đâu nhé',
    'cách mở trang thiết kế chuyến bay như thế nào?',
    'câu "mở trang danh mục dự án" có nghĩa là gì?',
    'bay',
    'AI',
    'dự án',
    'hôm nay trời có mưa không?',
  ]
  for (const msg of nonNavCases) {
    const res = planNavigationFromMessage(msg, { role: 'PROJECT_MANAGER' })
    assert.equal(res.matched, false, `Expected matched=false for: ${msg}`)
  }
})

test('V2 dynamic detail route without ID asks 1 clarification question instead of guessing', () => {
  const res = planNavigationFromMessage('mở chi tiết đợt bay', { role: 'PROJECT_MANAGER' })
  assert.equal(res.matched, true)
  assert.equal(res.needsClarification, true)
  assert.equal(res.action, undefined)
})

test('V2 mixed data + navigation preserves hasDataQuestion=true while proposing safe action', () => {
  const res = planNavigationFromMessage('dự án còn bao nhiêu lỗi và mở hộp thư tiếp nhận lỗi', {
    role: 'PROJECT_MANAGER',
  })
  assert.equal(res.matched, true)
  assert.equal(res.authorized, true)
  assert.equal(res.hasDataQuestion, true)
  assert.equal(res.action?.actionId, 'pm-ai-inbox')
})

test('V2 click-time validator blocks unsafe URLs, role mismatch, stale authEpoch, and unsaved form', () => {
  const validAction = {
    id: 'act-pm-survey-create',
    actionId: 'pm-survey-create',
    label: 'Tạo đợt bay khảo sát',
    path: '/pm/surveys/create',
    projectId: 'proj-1',
    authorized: true,
  }

  // Valid click
  const ok = validateNavigationClick(validAction, {
    isAuthenticated: true,
    role: 'PROJECT_MANAGER',
    authEpoch: 3,
    actionAuthEpoch: 3,
    permittedProjectIds: ['proj-1'],
  })
  assert.equal(ok.allowed, true)
  assert.equal(ok.targetPath, '/pm/surveys/create?projectId=proj-1')
  assert.equal(ok.trace.result, 'navigated')

  // Role mismatch (SUP clicking PM action)
  const wrongRole = validateNavigationClick(validAction, {
    isAuthenticated: true,
    role: 'SUPERVISOR',
    authEpoch: 3,
    actionAuthEpoch: 3,
  })
  assert.equal(wrongRole.allowed, false)
  assert.equal(wrongRole.trace.result, 'blocked_role')

  // Stale authEpoch
  const stale = validateNavigationClick(validAction, {
    isAuthenticated: true,
    role: 'PROJECT_MANAGER',
    authEpoch: 4,
    actionAuthEpoch: 3,
  })
  assert.equal(stale.allowed, false)
  assert.equal(stale.trace.result, 'blocked_auth')

  // Unsaved form blocker
  const unsaved = validateNavigationClick(validAction, {
    isAuthenticated: true,
    role: 'PROJECT_MANAGER',
    authEpoch: 3,
    actionAuthEpoch: 3,
    hasUnsavedFormChanges: true,
  })
  assert.equal(unsaved.allowed, false)
  assert.equal(unsaved.trace.result, 'blocked_unsaved')

  // External/JS href injection blocked
  const evil = validateNavigationClick(
    { id: 'x', actionId: 'unknown', label: 'Evil', path: 'javascript:alert(1)', authorized: true },
    { isAuthenticated: true, role: 'PROJECT_MANAGER', authEpoch: 1 },
  )
  assert.equal(evil.allowed, false)
  assert.equal(evil.trace.result, 'invalid_target')

  const external = validateNavigationClick(
    { id: 'x2', actionId: 'unknown2', label: 'Ext', path: 'https://evil.example/pm/surveys', authorized: true },
    { isAuthenticated: true, role: 'PROJECT_MANAGER', authEpoch: 1 },
  )
  assert.equal(external.allowed, false)
  assert.equal(external.trace.result, 'invalid_target')
})

test('V2 Biên bản 17/12/2026 — full 24-case navigation matrix (12 queries x 2 roles)', () => {
  const cases = [
    ['mở trang thiết kế chuyến bay', '/pm/surveys/create', 'REFUSED_WITH_ALT:/sup/surveys'],
    ['mở trang tạo đợt khảo sát', '/pm/surveys/create', 'REFUSED_WITH_ALT:/sup/surveys'],
    ['mở đợt bay drone', '/pm/surveys', '/sup/surveys'],
    ['mở báo cáo', '/pm/reports', '/sup/risk-analytics'],
    ['mở trang nghiệm thu', '/pm/acceptance', '/sup/acceptance'],
    ['mở tommy', '/pm/tommy', '/sup/tommy'],
    ['mở dự án', '/pm/projects', '/sup/projects'],
    ['đừng mở dự án', 'NO_MATCH', 'NO_MATCH'],
    ['còn bao nhiêu lỗi mở ở dự án này', 'NO_MATCH', 'NO_MATCH'],
    ['mở đội bay drone', 'REFUSED', '/sup/drones'],
    ['đi đến lịch sử tiến độ', '/pm/project-timeline', '/sup/project-timeline'],
    ['thiết kế chuyến bay', '/pm/surveys/create', 'REFUSED_WITH_ALT:/sup/surveys'],
  ]

  const formatResult = (r) => {
    if (!r.matched) return 'NO_MATCH'
    if (!r.authorized) {
      return r.alternativeAction ? `REFUSED_WITH_ALT:${r.alternativeAction.path}` : 'REFUSED'
    }
    return r.action?.path ?? 'CLARIFY'
  }

  for (const [query, expectedPm, expectedSup] of cases) {
    const pm = planNavigationFromMessage(query, { role: 'PROJECT_MANAGER' })
    const sup = planNavigationFromMessage(query, { role: 'SUPERVISOR' })
    assert.equal(formatResult(pm), expectedPm, `PM mismatch for "${query}"`)
    assert.equal(formatResult(sup), expectedSup, `SUP mismatch for "${query}"`)
  }
})
