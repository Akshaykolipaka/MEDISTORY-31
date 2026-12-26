import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import {
  WORKSPACE_LOADER_FADE_MS,
  WORKSPACE_LOADER_MIN_MS,
  remainingHoldMs,
  shouldHoldWorkspaceLoader,
  workspaceLoaderCaption,
} from '../../lib/ecgWaveform'
import { WorkspaceLoader } from './WorkspaceLoader'

function previewRequested(search) {
  if (!import.meta.env.DEV) return false
  try {
    return new URLSearchParams(search).get('previewLoader') === '1'
  } catch {
    return false
  }
}

export function WorkspaceLoaderGate() {
  const location = useLocation()
  const {
    session,
    profile,
    loading,
    profileError,
    handoffActive,
    handoffCaption,
    endWorkspaceHandoff,
  } = useAuth()

  const preview = previewRequested(location.search)
  const wanted =
    preview ||
    shouldHoldWorkspaceLoader({
      handoffActive,
      loading,
      session,
      profile,
      profileError,
      pathname: location.pathname,
    })

  const [mounted, setMounted] = useState(wanted)
  const [exiting, setExiting] = useState(false)
  const shownAtRef = useRef(wanted ? Date.now() : 0)
  const holdForMinRef = useRef(Boolean(handoffActive || session))

  useEffect(() => {
    if (wanted) {
      if (!shownAtRef.current) shownAtRef.current = Date.now()
      if (handoffActive || session) holdForMinRef.current = true
      setMounted(true)
      setExiting(false)
      return undefined
    }

    if (!mounted) return undefined

    const minMs = holdForMinRef.current ? WORKSPACE_LOADER_MIN_MS : 0
    const waitMs = preview ? 0 : remainingHoldMs(shownAtRef.current, Date.now(), minMs)
    let fadeTimer = 0
    const holdTimer = window.setTimeout(() => {
      setExiting(true)
      fadeTimer = window.setTimeout(() => {
        setMounted(false)
        setExiting(false)
        shownAtRef.current = 0
        holdForMinRef.current = false
        endWorkspaceHandoff()
      }, WORKSPACE_LOADER_FADE_MS)
    }, waitMs)

    return () => {
      window.clearTimeout(holdTimer)
      window.clearTimeout(fadeTimer)
    }
  }, [wanted, mounted, handoffActive, session, preview, endWorkspaceHandoff])

  if (!mounted) return null

  return (
    <WorkspaceLoader
      exiting={exiting}
      caption={workspaceLoaderCaption({
        handoffCaption,
        profile,
        loading,
      })}
    />
  )
}
