import React, { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { getAuthorizedCommandsData, resolveRouteMeta, type NavRoleCode } from '@/config/navigationCore'
import { useAuthStore } from '@/store/authStore'
import { useTommyStore } from './tommyStore'
import { TommyFloatingAssistant } from './TommyFloatingAssistant'

interface TommyProviderProps {
  children: React.ReactNode
}

export function TommyProvider({ children }: TommyProviderProps) {
  const { pathname, search } = useLocation()
  const authStatus = useAuthStore((s) => s.status)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword)
  const authEpoch = useAuthStore((s) => s.authEpoch)
  const user = useAuthStore((s) => s.user)

  const checkHealth = useTommyStore((s) => s.checkHealth)
  const bootstrapSso = useTommyStore((s) => s.bootstrapSso)
  const purgeForAuthChange = useTommyStore((s) => s.purgeForAuthChange)
  const syncAppContext = useTommyStore((s) => s.syncAppContext)
  const setViewMode = useTommyStore((s) => s.setViewMode)
  const viewMode = useTommyStore((s) => s.viewMode)
  const messagesCount = useTommyStore((s) => s.messages.length)
  const executionPhase = useTommyStore((s) => s.executionPhase)
  const sessionToken = useTommyStore((s) => s.sessionToken)
  const projects = useTommyStore((s) => s.projects)
  const selectedProjectId = useTommyStore((s) => s.selectedProjectId)
  const selectProject = useTommyStore((s) => s.selectProject)

  const prevIdentityRef = useRef<string | null>(null)
  const isOnTommyRoute = /^\/(pm|sup)\/tommy(\/|$)/i.test(pathname)

  // Section 2: Single Sign-On lifecycle bound strictly to RoadGuard authStore (userId, role, authEpoch)
  useEffect(() => {
    const identityKey =
      authStatus === 'authenticated' && isAuthenticated && user?.id && !mustChangePassword
        ? `${user.id}:${user.role}:${authEpoch}`
        : null

    if (prevIdentityRef.current !== null && prevIdentityRef.current !== identityKey) {
      purgeForAuthChange(authEpoch)
    }
    prevIdentityRef.current = identityKey

    if (identityKey) {
      void bootstrapSso()
    }
  }, [authStatus, isAuthenticated, mustChangePassword, authEpoch, user?.id, user?.role, bootstrapSso, purgeForAuthChange])

  // Auto-sync Tommy's active project context when user opens a Project Detail / Alignment route
  useEffect(() => {
    if (!sessionToken) return
    const match = /^\/(?:pm|sup)\/projects\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)
    const urlProjectId = match?.[1]
    if (
      urlProjectId &&
      urlProjectId !== selectedProjectId &&
      projects.some((p) => p.projectId.toLowerCase() === urlProjectId.toLowerCase())
    ) {
      void selectProject(urlProjectId)
    }
  }, [pathname, sessionToken, projects, selectedProjectId, selectProject])

  // Initial health check against real Tommy backend (127.0.0.1:18010 via /tommy-api)
  useEffect(() => {
    void checkHealth()
  }, [checkHealth])

  // Auto-sync structured application context ONLY after route commit (useLocation)
  useEffect(() => {
    const navRole: NavRoleCode | null =
      user?.role === 'SUPERVISOR'
        ? 'SUPERVISOR'
        : user?.role === 'PROJECT_MANAGER'
          ? 'PROJECT_MANAGER'
          : null

    const meta = resolveRouteMeta(pathname, navRole ?? undefined)
    const availableRoutes = getAuthorizedCommandsData(navRole ?? undefined)
      .filter((cmd) => Boolean(cmd.path))
      .map((cmd) => ({ id: cmd.id, label: cmd.label, path: cmd.path! }))

    syncAppContext({
      pathname,
      search,
      routeId: meta.routeId,
      pageTitle: meta.pageTitle,
      groupTitle: meta.groupTitle,
      basePath: meta.basePath,
      userRole: navRole,
      userDisplayName: user?.full_name || '',
      selectedEntityLabel: meta.params?.id || null,
      availableRoutes,
      navigationHistory: [],
    })
  }, [pathname, search, user?.role, user?.full_name, syncAppContext])

  // Seamless Full Page <-> Floating Assistant mode coordination (no shared layoutId)
  useEffect(() => {
    if (isOnTommyRoute) {
      if (viewMode !== 'full') setViewMode('full')
    } else if (viewMode === 'full') {
      const hasActivity =
        messagesCount > 0 ||
        executionPhase === 'understanding' ||
        executionPhase === 'planning' ||
        executionPhase === 'executing' ||
        executionPhase === 'synthesizing'
      setViewMode(hasActivity ? 'floating' : 'minimized')
    }
  }, [isOnTommyRoute, viewMode, setViewMode, messagesCount, executionPhase])

  return (
    <>
      {children}
      {!isOnTommyRoute && <TommyFloatingAssistant />}
    </>
  )
}
