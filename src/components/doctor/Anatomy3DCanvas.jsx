import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { prepareAtlas } from '../../anatomy-studio/discovery'
import { defaultVisible } from '../../anatomy-studio/anatomy'
import { initial } from '../../anatomy-studio/studio'
import { computeAnatomyHighlights, regionForAtlasPart } from '../../lib/anatomyHighlightMatcher'

// The exact Anatomy Studio renderer from MEDISTORY-PATIENT-BRIEF, vendored unchanged.
// Loaded on demand so the studio code only downloads when the 3D view is shown.
const AnatomyScene = lazy(() => import('../../anatomy-studio/scene'))

// Module-scope atlas cache: switching tabs/views or toggling gender re-uses the
// already parsed + prepared atlas, so revisits are instant with no reload lag.
const atlasCache = new Map()
const atlasInflight = new Map()

function studioSex(gender) {
  return gender === 'female' ? 'female' : 'male'
}

function manifestFor(sex) {
  return sex === 'female' ? '/models/atlas-female.json' : '/models/atlas.json'
}

export function loadStudioAtlas(sex) {
  if (atlasCache.has(sex)) return Promise.resolve(atlasCache.get(sex))
  if (atlasInflight.has(sex)) return atlasInflight.get(sex)
  const manifest = manifestFor(sex)
  const promise = fetch(manifest)
    // Retry once: the first request for the atlas was occasionally cancelled
    // (net::ERR_ABORTED) on a fresh visit, which left the viewer on its error card.
    .catch(() => new Promise((resolve) => setTimeout(resolve, 200)).then(() => fetch(manifest)))
    .then((response) => {
      if (!response.ok) throw new Error('Catalogue unavailable')
      return response.json()
    })
    .then((data) => {
      const atlas = prepareAtlas(data)
      atlasCache.set(sex, atlas)
      atlasInflight.delete(sex)
      return atlas
    })
    .catch((error) => {
      atlasInflight.delete(sex)
      throw error
    })
  atlasInflight.set(sex, promise)
  return promise
}

// Same initial view as Anatomy Studio's Patient Brief (studio.initial).
function studioInitial(sex) {
  return initial(sex)
}

const ORGAN_SYSTEMS = [
  'cardiac',
  'respiratory',
  'digestive',
  'urinary',
  'endocrine',
  'reproductive',
  'lymphatic',
  'sensory',
]

function visibleForLayer(sex, layer) {
  switch (layer) {
    case 'muscles':
      return sex === 'female' ? ['muscular', 'donor-muscle'] : ['muscular']
    case 'nerves':
      return sex === 'female' ? ['nervous', 'brain'] : ['nervous']
    case 'skeleton':
      return ['skeletal']
    case 'organs':
      return ORGAN_SYSTEMS
    case 'all':
    default:
      return studioInitial(sex).visible
  }
}

const VIEW_FOR_PRESET = {
  anterior: 'front',
  posterior: 'back',
  lateral: 'side',
  reset: 'three-quarter',
}

// Clinical regions (AnatomyExplorer) -> atlas structures, by name.
const REGION_MATCHERS = {
  heart: (p) =>
    p.system === 'cardiac' && !/ventricle|foramen/i.test(p.name) ||
    /\bheart\b|cardiac|myocard|coronary/i.test(p.name),
  neuro: (p) => p.system === 'brain' || p.system === 'nervous',
  endocrine: (p) => /thyroid gland|parathyroid/i.test(p.name) || p.system === 'endocrine',
  metabolic: (p) => /pancrea/i.test(p.name) && !/vein|artery|arterial/i.test(p.name),
  renal: (p) => /kidney/i.test(p.name),
  skeletal: (p) => p.system === 'skeletal',
  lungs: (p) => /lung|bronch|trachea/i.test(p.name) || p.system === 'respiratory',
}

const STATUS_SEVERITY = {
  documented: 'high',
  medication: 'moderate',
  lab: 'low',
}

function regionForPart(part) {
  // Most specific organs first so e.g. the thyroid gland is endocrine, not respiratory cartilage.
  for (const id of ['endocrine', 'renal', 'metabolic', 'heart', 'lungs', 'neuro', 'skeletal']) {
    if (id === 'endocrine' && !/thyroid gland|parathyroid/i.test(part.name)) continue
    if (REGION_MATCHERS[id](part)) return id
  }
  return null
}

function useNightTheme() {
  const read = () =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'night'
  const [night, setNight] = useState(read)
  useEffect(() => {
    const observer = new MutationObserver(() => setNight(read()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return night
}

class SceneErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) return this.props.fallback
    return this.props.children
  }
}

export function Anatomy3DCanvas({
  gender = 'neutral',
  activeLayer = 'all',
  facts = [],
  regionContexts = {},
  selectedRegionId = 'heart',
  activeSubstructure = null,
  regionSelectionTick = 0,
  onSelectRegion = null,
  onHoverSubstructure = null,
}) {
  const sex = studioSex(gender)
  const night = useNightTheme()
  const [preset, setPreset] = useState('reset')
  const [atlas, setAtlas] = useState(() => atlasCache.get(sex) || null)
  const [loadError, setLoadError] = useState('')
  const [sceneError, setSceneError] = useState('')
  const [progress, setProgress] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const [view, setView] = useState({ view: 'three-quarter', reset: 0 })
  const [pickedIds, setPickedIds] = useState(null)
  // Only highlight a clinical region on the model after the user picks one in the
  // explorer, so the first view matches Anatomy Studio's untouched default look.
  const [regionChosen, setRegionChosen] = useState(false)
  const lastRegionRef = useRef(selectedRegionId)

  const callbacksRef = useRef({ onSelectRegion, onHoverSubstructure })
  callbacksRef.current = { onSelectRegion, onHoverSubstructure }

  useEffect(() => {
    let cancelled = false
    setLoadError('')
    setSceneError('')
    const cached = atlasCache.get(sex)
    if (cached) {
      setAtlas(cached)
      return undefined
    }
    setAtlas(null)
    setProgress(0)
    loadStudioAtlas(sex)
      .then((loaded) => {
        if (!cancelled) setAtlas(loaded)
      })
      .catch(() => {
        if (!cancelled) setLoadError('The 3D anatomy model could not load. Check your connection and try again.')
      })
    return () => {
      cancelled = true
    }
  }, [sex, reloadKey])

  // Reset the picked structure when the body changes.
  useEffect(() => {
    setPickedIds(null)
  }, [sex])

  useEffect(() => {
    if (lastRegionRef.current === selectedRegionId && regionSelectionTick === 0) return
    lastRegionRef.current = selectedRegionId
    setRegionChosen(true)
    setPickedIds(null)
  }, [selectedRegionId, regionSelectionTick])

  useEffect(() => {
    if (activeSubstructure) {
      setPickedIds(null)
    }
  }, [activeSubstructure])

  const partsById = useMemo(() => {
    const map = new Map()
    if (atlas) for (const part of atlas.parts) map.set(part.id, part)
    return map
  }, [atlas])

  const regionParts = useMemo(() => {
    const map = {}
    if (!atlas) return map
    for (const regionId of Object.keys(REGION_MATCHERS)) {
      map[regionId] = atlas.parts.filter((p) => REGION_MATCHERS[regionId](p)).map((p) => p.id)
    }
    return map
  }, [atlas])

  // Real report findings + right-panel / substructure selection -> exact 3D mesh highlights & beacons.
  const highlights = useMemo(() => {
    if (!atlas) return { conditionHighlights: undefined, selectedPartIds: [], focusBeacons: [] }
    const computed = computeAnatomyHighlights({
      parts: atlas.parts,
      facts,
      regionContexts,
      selectedRegionId,
      regionChosen,
      activeSubstructure,
      pickedIds,
    })
    return {
      conditionHighlights: Object.keys(computed.conditionHighlights).length
        ? computed.conditionHighlights
        : undefined,
      selectedPartIds: computed.selectedPartIds,
      focusBeacons: computed.focusBeacons,
    }
  }, [atlas, facts, regionContexts, selectedRegionId, regionChosen, activeSubstructure, pickedIds])

  const state = useMemo(() => {
    const base = studioInitial(sex)
    return {
      ...base,
      visible: visibleForLayer(sex, activeLayer),
      selected: highlights.selectedPartIds,
      view: view.view,
      reset: view.reset,
    }
  }, [sex, activeLayer, highlights.selectedPartIds, view])

  const framing = useMemo(() => ({ left: 0, right: 0, top: 26, bottom: 48 }), [])

  const handleSelect = (id) => {
    const part = partsById.get(id)
    if (!part) return
    const regionId = regionForAtlasPart(part) || regionForPart(part)
    setPickedIds([id])
    const sub = {
      id: part.id,
      regionId: regionId || selectedRegionId,
      label: part.name.charAt(0).toUpperCase() + part.name.slice(1),
      detail: '',
    }
    if (regionId) callbacksRef.current.onSelectRegion?.(regionId, sub)
    callbacksRef.current.onHoverSubstructure?.(sub)
  }

  const triggerPreset = (presetId) => {
    setPreset(presetId)
    setView((prev) => ({ view: VIEW_FOR_PRESET[presetId] || 'three-quarter', reset: prev.reset + 1 }))
  }

  const retry = () => {
    atlasCache.delete(sex)
    setSceneError('')
    setReloadKey((k) => k + 1)
  }

  const loading = !atlas && !loadError
  const errorText = loadError || sceneError
  const streaming = atlas && progress < 100

  return (
    <div
      data-testid="anatomy-3d-stage"
      data-anatomy-model="anatomy-studio"
      data-anatomy-sex={sex}
      data-studio-backdrop="dark"
      data-highlight-count={highlights.conditionHighlights ? Object.keys(highlights.conditionHighlights).length : 0}
      data-selected-count={highlights.selectedPartIds.length}
      data-beacon-count={highlights.focusBeacons.length}
      data-cursor="Drag 3D"
      style={{
        backgroundColor: '#16191e',
        backgroundImage:
          'radial-gradient(ellipse at 50% 42%, rgba(255,255,255,0.06) 0%, rgba(15,18,23,0.45) 75%), radial-gradient(rgba(255,255,255,0.10) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 22px 22px',
      }}
      className="relative mx-auto w-full min-w-0 max-w-full h-[min(460px,78vw)] sm:h-[540px] rounded-2xl border border-[#2C3240] shadow-[0_22px_52px_rgba(12,15,24,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden"
    >
      <style>{ANATOMY_STUDIO_SCENE_CSS}</style>

      {/* Anatomy Studio viewport (absolute .scene fills this relative stage) */}
      <div className="absolute inset-0">
        {atlas && !sceneError && (
          <SceneErrorBoundary
            key={`${sex}-${reloadKey}`}
            fallback={null}
          >
            <Suspense fallback={null}>
              <AnatomyScene
                key={`studio-${sex}-${reloadKey}`}
                atlas={atlas}
                state={state}
                conditionHighlights={highlights.conditionHighlights}
                focusBeacons={highlights.focusBeacons}
                progressivePicking={true}
                dark={true}
                framing={framing}
                onSelect={handleSelect}
                onProgress={(percent) => setProgress(Math.round(percent))}
                onError={(message) => setSceneError(message)}
              />
            </Suspense>
          </SceneErrorBoundary>
        )}
      </div>

      {(loading || streaming) && !errorText && (
        <div
          role="status"
          aria-live="polite"
          data-testid="anatomy-3d-loading"
          className="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-lg border border-white/15 bg-[#101318]/85 backdrop-blur-md px-2.5 py-1 text-[10px] font-mono font-semibold text-[#E8ECF5]"
        >
          {loading ? 'Loading 3D anatomy…' : `Loading 3D anatomy · ${progress}%`}
        </div>
      )}

      {errorText && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="rounded-2xl border border-[#DCD5B9] bg-[#FFFDF5] p-4 text-center shadow-[0_10px_24px_rgba(17,22,58,0.16)]" role="alert">
            <p className="text-xs font-bold text-[#1525A8]">3D model unavailable</p>
            <p className="text-[11px] text-[#535775] mt-1">{errorText}</p>
            <button type="button" onClick={retry} className="btn-ios-soft mt-3 px-3 min-h-[34px] text-[11px]">
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Subtle top-left drag/zoom guidance */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-lg border border-white/15 bg-[#101318]/80 backdrop-blur-md px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] font-mono font-semibold text-[#D6DCE8]">
        <span className="sm:hidden">Drag 360° · Zoom</span>
        <span className="hidden sm:inline">Drag 360° · Scroll to zoom</span>
      </div>

      {/* Unified bottom control dock (Anterior / Posterior / Lateral / Reset) */}
      <div
        role="group"
        aria-label="3D anatomy camera views"
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 sm:gap-1 rounded-xl border border-white/15 bg-[#101318]/88 backdrop-blur-md p-1 shadow-[0_12px_28px_rgba(0,0,0,0.45)] max-w-[calc(100%-16px)]"
      >
        {[
          { id: 'anterior', label: 'Anterior' },
          { id: 'posterior', label: 'Posterior' },
          { id: 'lateral', label: 'Lateral' },
        ].map((item) => {
          const active = preset === item.id
          return (
            <button
              key={item.id}
              type="button"
              data-cursor="Rotate"
              aria-pressed={active}
              onClick={() => triggerPreset(item.id)}
              className={`rounded-lg px-2 sm:px-3 py-1.5 min-h-[32px] text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap transition-[background-color,color] duration-200 ${
                active
                  ? 'bg-[#2541E8] text-white shadow-[0_4px_12px_rgba(37,65,232,0.4)]'
                  : 'text-[#D8DEE9] hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          )
        })}
        <button
          type="button"
          data-cursor="Reset"
          onClick={() => triggerPreset('reset')}
          aria-label="Reset 3D view"
          className="inline-flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1.5 min-h-[32px] text-[10.5px] sm:text-[11px] font-semibold text-[#A9B4C7] hover:bg-white/10 hover:text-white whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3 shrink-0" />
          Reset
        </button>
      </div>
    </div>
  )
}

// Minimal sizing rules the studio relies on for its .scene host (from its globals.css).
const ANATOMY_STUDIO_SCENE_CSS = `
[data-testid="anatomy-3d-stage"] .scene{position:absolute;inset:0;width:100%;height:100%;pointer-events:auto}
[data-testid="anatomy-3d-stage"] .scene canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}
`

