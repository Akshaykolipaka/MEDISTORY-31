import { useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  GitCompare,
  Minus,
  Pill,
  Sparkles,
  Stethoscope,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { apiRequest } from '../../lib/api'
import { ErrorState, LoadingSkeleton } from '../ui/States'
import { DaylightWaveBackdrop } from '../ui/DaylightAccents'

const LAB_STATUS_STYLE = {
  improved: {
    label: 'Improved',
    pill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    pct: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  worsened: {
    label: 'Worsened',
    pill: 'bg-rose-100 text-rose-800 border-rose-200',
    pct: 'text-rose-700 bg-rose-50 border-rose-200',
  },
  stable: {
    label: 'Stable',
    pill: 'bg-slate-100 text-slate-700 border-slate-200',
    pct: 'text-slate-600 bg-slate-50 border-slate-200',
  },
  changed: {
    label: 'Changed',
    pill: 'bg-amber-100 text-amber-800 border-amber-200',
    pct: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  new: {
    label: 'New Test',
    pill: 'bg-blue-100 text-primary-navy border-blue-200',
    pct: 'text-primary-navy bg-blue-50 border-blue-200',
  },
}

function formatSignedNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return ''
  const num = Number(value)
  return num > 0 ? `+${num}` : `${num}`
}

function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null
  const num = Number(value)
  return num > 0 ? `+${num.toFixed(1)}%` : `${num.toFixed(1)}%`
}

function formatRegimen(dosage, frequency) {
  return [dosage, frequency].filter(Boolean).join(' · ') || '—'
}

export function CompareTab({ patientId, onOpenDocument }) {
  const [mode, setMode] = useState('delta')
  const [year, setYear] = useState('2023')
  const [visits, setVisits] = useState([])
  const [visitId, setVisitId] = useState('')
  const [reportOptions, setReportOptions] = useState([])
  const [beforeDocId, setBeforeDocId] = useState('')
  const [afterDocId, setAfterDocId] = useState('')
  const [diff, setDiff] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const runCompare = async (overrideMode = mode, overrides = {}) => {
    setLoading(true)
    setError('')
    try {
      const targetBefore = overrides.beforeDocId ?? beforeDocId
      const targetAfter = overrides.afterDocId ?? afterDocId
      const body = {
        mode: overrideMode,
        year: overrideMode === 'year' ? Number(year) : null,
        visit_id: overrideMode === 'visit' && visitId ? visitId : null,
        before_doc_id: overrideMode === 'delta' && targetBefore ? targetBefore : null,
        after_doc_id: overrideMode === 'delta' && targetAfter ? targetAfter : null,
        include_narrative: true,
      }
      const res = await apiRequest(`/patients/${patientId}/compare`, { method: 'POST', body })
      setDiff(res)
      if (overrideMode === 'delta' && Array.isArray(res.options)) {
        setReportOptions(res.options)
        if (!targetBefore && res.before?.document_id) setBeforeDocId(res.before.document_id)
        if (!targetAfter && res.after?.document_id) setAfterDocId(res.after.document_id)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    setDiff(null)
    setBeforeDocId('')
    setAfterDocId('')

    apiRequest(`/patients/${patientId}/timeline?category=hospital_visit`)
      .then((res) => {
        if (!active) return
        const list = res.dated || []
        setVisits(list)
        if (list.length > 0) {
          setVisitId(list[list.length - 1].visit_id || '')
        }
      })
      .catch(() => {})

    apiRequest(`/patients/${patientId}/compare/options`)
      .then((res) => {
        if (!active) return
        const opts = res.options || []
        setReportOptions(opts)
        const defBefore = res.default_before_doc_id || ''
        const defAfter = res.default_after_doc_id || ''
        setBeforeDocId(defBefore)
        setAfterDocId(defAfter)
        runCompare('delta', { beforeDocId: defBefore, afterDocId: defAfter })
      })
      .catch(() => {
        if (!active) return
        runCompare('delta')
      })

    return () => {
      active = false
    }
  }, [patientId])

  const handleSwap = () => {
    if (!beforeDocId || !afterDocId) return
    const nextBefore = afterDocId
    const nextAfter = beforeDocId
    setBeforeDocId(nextBefore)
    setAfterDocId(nextAfter)
    runCompare('delta', { beforeDocId: nextBefore, afterDocId: nextAfter })
  }

  const sameDocSelected = Boolean(beforeDocId && afterDocId && beforeDocId === afterDocId)
  const isDelta = diff?.mode === 'delta'

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      <section className="daylight-card p-4 sm:p-5 space-y-4 min-w-0">
        <div className="min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wider text-muted-slate mb-2">
            Compare Mode
          </span>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {[
              { id: 'delta', label: 'Before vs After (Lab & Med Delta)' },
              { id: 'last-visit', label: 'What Changed Since Last Visit' },
              { id: 'year', label: 'Time Machine (Year vs Today)' },
              { id: 'visit', label: 'Visit vs Today' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id)
                  runCompare(m.id)
                }}
                className={`rounded-full px-4 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs font-semibold text-center transition-[background-color,color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
                  mode === m.id
                    ? 'bg-primary-navy text-white shadow-pill'
                    : 'border border-warm-border bg-warm-canvas text-ink hover:bg-pale-lavender'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {mode === 'delta' && reportOptions.length >= 2 && (
          <div className="pt-2 border-t border-warm-border/70 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] md:items-end min-w-0">
            <div className="min-w-0">
              <label htmlFor="cmp-before-doc" className="block text-xs font-semibold text-muted-slate mb-1">
                Before Report
              </label>
              <select
                id="cmp-before-doc"
                value={beforeDocId}
                onChange={(e) => setBeforeDocId(e.target.value)}
                className="input-ios w-full max-w-full py-2 min-h-[40px] text-xs"
              >
                {reportOptions.map((opt) => (
                  <option key={opt.document_id} value={opt.document_id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwap}
              title="Swap Before and After reports"
              aria-label="Swap Before and After reports"
              className="btn-ios-soft px-3 py-2 min-h-[40px] text-xs inline-flex items-center justify-center gap-1.5 self-stretch md:self-end"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              <span className="md:hidden">Swap</span>
            </button>

            <div className="min-w-0">
              <label htmlFor="cmp-after-doc" className="block text-xs font-semibold text-muted-slate mb-1">
                After Report
              </label>
              <select
                id="cmp-after-doc"
                value={afterDocId}
                onChange={(e) => setAfterDocId(e.target.value)}
                className="input-ios w-full max-w-full py-2 min-h-[40px] text-xs"
              >
                {reportOptions.map((opt) => (
                  <option key={opt.document_id} value={opt.document_id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={sameDocSelected || loading}
              onClick={() => runCompare('delta')}
              className="btn-ios-primary px-5 py-2 min-h-[40px] text-xs disabled:opacity-50"
            >
              Compare
            </button>

            {sameDocSelected && (
              <p className="md:col-span-4 text-xs text-rose-700">
                Select two different reports to compute Before-vs-After changes.
              </p>
            )}
          </div>
        )}

        {mode === 'year' && (
          <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-warm-border/70">
            <div>
              <label htmlFor="cmp-year" className="block text-xs text-muted-slate mb-1">
                Snapshot Year
              </label>
              <input
                id="cmp-year"
                type="number"
                min="1950"
                max="2100"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="input-ios w-28 py-1.5 min-h-[38px]"
              />
            </div>
            <button
              type="button"
              onClick={() => runCompare('year')}
              className="btn-ios-primary px-5 py-1.5 min-h-[38px] text-xs"
            >
              Compare
            </button>
          </div>
        )}

        {mode === 'visit' && (
          <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-warm-border/70 min-w-0">
            <div className="min-w-0 flex-1 sm:flex-initial">
              <label htmlFor="cmp-visit" className="block text-xs text-muted-slate mb-1">
                Select Visit
              </label>
              <select
                id="cmp-visit"
                value={visitId}
                onChange={(e) => setVisitId(e.target.value)}
                className="input-ios w-full max-w-full py-1.5 min-h-[38px] text-xs"
              >
                {visits.map((v) => (
                  <option key={v.id} value={v.visit_id}>
                    {v.event_date} · {v.hospital_name || v.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => runCompare('visit')}
              className="btn-ios-primary px-5 py-1.5 min-h-[38px] text-xs"
            >
              Compare
            </button>
          </div>
        )}
      </section>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => runCompare(mode)} />
      ) : isDelta && diff.insufficient_data ? (
        <section className="daylight-card p-6 text-center space-y-2">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-pale-lavender text-primary-navy">
            <FileText className="h-5 w-5" />
          </div>
          <h3 className="font-display text-base font-bold text-primary-navy">
            Need at least 2 reports to compare
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-slate">
            {diff.message || 'Upload a second medical report or follow-up lab panel to view numeric lab deltas, medication changes, and clinical takeaways.'}
          </p>
        </section>
      ) : isDelta ? (
        <DeltaCompareView diff={diff} onOpenDocument={onOpenDocument} />
      ) : diff ? (
        <LegacyCompareView diff={diff} onOpenDocument={onOpenDocument} />
      ) : null}
    </div>
  )
}

function DeltaCompareView({ diff, onOpenDocument }) {
  const summary = diff.summary || {}
  const labs = diff.lab_changes || []
  const meds = diff.medication_changes || { added: [], stopped: [], dose_changed: [], continued: [] }
  const diags = diff.diagnosis_changes || { new: [], resolved_or_absent: [], ongoing: [] }
  const medChangedCount = (summary.stopped_meds || 0) + (summary.dose_changed_meds || 0)

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 min-w-0">
        <SummaryStatCard
          label="Improved Labs"
          value={summary.improved_labs || 0}
          tone="emerald"
          icon={<TrendingDown className="h-4 w-4" />}
        />
        <SummaryStatCard
          label="Worsened Labs"
          value={summary.worsened_labs || 0}
          tone="rose"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <SummaryStatCard
          label="New Meds"
          value={summary.added_meds || 0}
          tone="navy"
          icon={<Pill className="h-4 w-4" />}
        />
        <SummaryStatCard
          label="Stopped / Adjusted"
          value={medChangedCount}
          tone="amber"
          icon={<GitCompare className="h-4 w-4" />}
        />
      </div>

      {/* Gemini 3.5 Flash Clinical Takeaway */}
      <div className="daylight-navy-card relative overflow-hidden p-5 sm:p-6 min-w-0">
        <DaylightWaveBackdrop variant="navy" />
        <div className="relative z-10 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-soft-yellow min-w-0">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="truncate">Clinical Delta Takeaway</span>
            </div>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
              {diff.model_used && diff.model_used !== 'deterministic'
                ? diff.model_used
                : 'Deterministic summary'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/80 min-w-0">
            <span className="break-words font-medium text-white">{diff.before?.label || diff.snapshot_a_label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-soft-yellow" />
            <span className="break-words font-medium text-white">{diff.after?.label || diff.snapshot_b_label}</span>
          </div>

          <p className="text-sm leading-relaxed text-white/95 break-words">
            {diff.clinical_takeaway || diff.neutral_narrative}
          </p>

          {Array.isArray(diff.highlights) && diff.highlights.length > 0 && (
            <ul className="space-y-1.5 pt-1">
              {diff.highlights.map((h, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-white/90 min-w-0">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-soft-yellow mt-0.5" />
                  <span className="break-words min-w-0">{h}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {diff.before?.document_id && (
              <button
                type="button"
                onClick={() => onOpenDocument(diff.before.document_id, 1)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span>Open Before</span>
              </button>
            )}
            {diff.after?.document_id && (
              <button
                type="button"
                onClick={() => onOpenDocument(diff.after.document_id, 1)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span>Open After</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Lab Changes */}
      <section className="daylight-card p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-primary-navy">
            Lab & Vital Changes ({labs.length})
          </h3>
          <span className="text-[11px] text-muted-slate">
            {summary.stable_labs || 0} stable · {summary.new_labs || 0} new
          </span>
        </div>

        {labs.length === 0 ? (
          <p className="text-xs text-muted-slate">
            No lab or vital measurements were extracted in these two reports.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 min-w-0">
            {labs.map((lab) => {
              const style = LAB_STATUS_STYLE[lab.status] || LAB_STATUS_STYLE.changed
              const pctText = formatPercent(lab.percent_change)
              const deltaText =
                lab.delta !== null && lab.delta !== undefined
                  ? `${formatSignedNumber(lab.delta)}${lab.unit ? ` ${lab.unit}` : ''}`
                  : null

              return (
                <div
                  key={lab.canonical_key + (lab.after_citation?.fact_id || '')}
                  className="rounded-2xl border border-warm-border bg-warm-canvas/60 p-3.5 space-y-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-primary-navy break-words">{lab.name}</p>
                      {lab.reference_range && (
                        <p className="text-[11px] text-muted-slate break-words">
                          Ref: {lab.reference_range}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.pill}`}
                    >
                      {style.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                    <span className="rounded-lg bg-white border border-warm-border px-2 py-1 text-muted-slate break-words">
                      {lab.before_value ?? '—'} {lab.before_value && lab.unit ? lab.unit : ''}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-slate" />
                    <span className="rounded-lg bg-white border border-warm-border px-2 py-1 font-semibold text-ink break-words">
                      {lab.after_value ?? '—'} {lab.after_value && lab.unit ? lab.unit : ''}
                    </span>
                    {pctText && (
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.pct}`}>
                        {pctText}
                      </span>
                    )}
                    {deltaText && (
                      <span className="text-[11px] text-muted-slate">({deltaText})</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {lab.before_citation?.document_id && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDocument(lab.before_citation.document_id, lab.before_citation.source_page || 1)
                        }
                        className="btn-ios-soft px-2 py-0.5 min-h-[26px] text-[11px] inline-flex items-center gap-1"
                      >
                        Before p.{lab.before_citation.source_page || 1}
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                    {lab.after_citation?.document_id && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDocument(lab.after_citation.document_id, lab.after_citation.source_page || 1)
                        }
                        className="btn-ios-soft px-2 py-0.5 min-h-[26px] text-[11px] inline-flex items-center gap-1"
                      >
                        After p.{lab.after_citation.source_page || 1}
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Medication & Diagnosis Changes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 min-w-0">
        <section className="daylight-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-center gap-2">
            <Pill className="h-4 w-4 text-primary-navy shrink-0" />
            <h3 className="font-display text-sm font-bold text-primary-navy">Medication Changes</h3>
          </div>

          <MedGroup
            label="New Medications"
            tone="emerald"
            items={meds.added || []}
            onOpenDocument={onOpenDocument}
            renderDetail={(m) => formatRegimen(m.after_dosage, m.after_frequency)}
          />
          <MedGroup
            label="Stopped Medications"
            tone="rose"
            items={meds.stopped || []}
            onOpenDocument={onOpenDocument}
            renderDetail={(m) => `Was: ${formatRegimen(m.before_dosage, m.before_frequency)}`}
          />
          <MedGroup
            label="Dose / Frequency Changed"
            tone="amber"
            items={meds.dose_changed || []}
            onOpenDocument={onOpenDocument}
            renderDetail={(m) =>
              `${formatRegimen(m.before_dosage, m.before_frequency)} → ${formatRegimen(m.after_dosage, m.after_frequency)}`
            }
          />
          <MedGroup
            label="Continued"
            tone="slate"
            items={meds.continued || []}
            onOpenDocument={onOpenDocument}
            renderDetail={(m) => formatRegimen(m.after_dosage || m.before_dosage, m.after_frequency || m.before_frequency)}
          />
        </section>

        <section className="daylight-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-primary-navy shrink-0" />
            <h3 className="font-display text-sm font-bold text-primary-navy">
              Diagnosis & Condition Changes
            </h3>
          </div>

          <DiagGroup
            label="New Diagnoses"
            tone="rose"
            items={diags.new || []}
            onOpenDocument={onOpenDocument}
          />
          <DiagGroup
            label="Not Listed in After Report"
            tone="emerald"
            items={diags.resolved_or_absent || []}
            onOpenDocument={onOpenDocument}
          />
          <DiagGroup
            label="Ongoing Conditions"
            tone="slate"
            items={diags.ongoing || []}
            onOpenDocument={onOpenDocument}
          />
        </section>
      </div>
    </div>
  )
}

function SummaryStatCard({ label, value, tone, icon }) {
  const tones = {
    emerald: 'bg-emerald-50/80 border-emerald-200 text-emerald-800',
    rose: 'bg-rose-50/80 border-rose-200 text-rose-800',
    navy: 'bg-pale-lavender/60 border-warm-border text-primary-navy',
    amber: 'bg-amber-50/80 border-amber-200 text-amber-800',
  }
  return (
    <div className={`rounded-2xl border p-3.5 min-w-0 ${tones[tone] || tones.navy}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80 truncate">
          {label}
        </span>
        <span className="shrink-0 opacity-80">{icon}</span>
      </div>
      <p className="mt-1 font-display text-2xl font-bold leading-none">{value}</p>
    </div>
  )
}

function MedGroup({ label, tone, items, onOpenDocument, renderDetail }) {
  const badgeTone = {
    emerald: 'bg-emerald-100 text-emerald-800',
    rose: 'bg-rose-100 text-rose-800',
    amber: 'bg-amber-100 text-amber-800',
    slate: 'bg-slate-100 text-slate-700',
  }
  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{label}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeTone[tone]}`}>
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-slate flex items-center gap-1.5">
          <Minus className="h-3 w-3 shrink-0" /> None
        </p>
      ) : (
        <ul className="space-y-2 divide-y divide-warm-border/70">
          {items.map((m, idx) => {
            const cite = m.after_citation || m.before_citation
            return (
              <li key={idx} className="pt-2 first:pt-0 flex items-start justify-between gap-2 text-xs min-w-0">
                <div className="min-w-0">
                  <p className="font-semibold text-ink break-words">{m.name}</p>
                  <p className="text-[11px] text-muted-slate break-words">{renderDetail(m)}</p>
                </div>
                {cite?.document_id && (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(cite.document_id, cite.source_page || 1)}
                    className="btn-ios-soft shrink-0 px-2 py-1 min-h-[26px] text-[11px] inline-flex items-center gap-1"
                  >
                    p.{cite.source_page || 1}
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function DiagGroup({ label, tone, items, onOpenDocument }) {
  const badgeTone = {
    emerald: 'bg-emerald-100 text-emerald-800',
    rose: 'bg-rose-100 text-rose-800',
    slate: 'bg-slate-100 text-slate-700',
  }
  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{label}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeTone[tone]}`}>
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-slate flex items-center gap-1.5">
          <Minus className="h-3 w-3 shrink-0" /> None
        </p>
      ) : (
        <ul className="space-y-2 divide-y divide-warm-border/70">
          {items.map((d, idx) => {
            const cite = d.after_citation || d.before_citation
            return (
              <li key={idx} className="pt-2 first:pt-0 flex items-center justify-between gap-2 text-xs min-w-0">
                <span className="font-medium text-ink break-words min-w-0">{d.name}</span>
                {cite?.document_id && (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(cite.document_id, cite.source_page || 1)}
                    className="btn-ios-soft shrink-0 px-2 py-1 min-h-[26px] text-[11px] inline-flex items-center gap-1"
                  >
                    p.{cite.source_page || 1}
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function LegacyCompareView({ diff, onOpenDocument }) {
  return (
    <div className="space-y-5 min-w-0">
      <div className="daylight-navy-card relative overflow-hidden p-6">
        <DaylightWaveBackdrop variant="navy" />
        <div className="relative z-10 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-soft-yellow">
            <GitCompare className="h-4 w-4 shrink-0" />
            <span className="break-words">
              {diff.snapshot_a_label} → {diff.snapshot_b_label}
            </span>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-white/95">{diff.neutral_narrative}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 min-w-0">
        <SectionList
          title={`Medication Changes (${diff.medication_changes?.length || 0})`}
          items={diff.medication_changes || []}
          renderRow={(m) => (
            <div className="flex items-center justify-between gap-2 text-xs min-w-0">
              <div className="min-w-0 break-words">
                <span className="font-semibold text-primary-navy capitalize">{m.change_type.replace('_', ' ')}: </span>
                <span className="text-ink font-medium">{m.medication}</span>
                {m.from_dosage || m.to_dosage ? (
                  <span className="text-muted-slate">
                    {' '}
                    ({m.from_dosage || '—'} → {m.to_dosage || 'stopped'})
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => onOpenDocument(m.document_id, m.source_page)}
                className="btn-ios-soft shrink-0 px-2.5 py-1 min-h-[28px]"
              >
                p.{m.source_page}
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          )}
        />

        <SectionList
          title={`Lab Changes (${diff.lab_changes?.length || 0})`}
          items={diff.lab_changes || []}
          renderRow={(l) => (
            <div className="flex items-center justify-between gap-2 text-xs min-w-0">
              <div className="min-w-0 break-words">
                <span className="font-semibold text-ink">{l.name}: </span>
                <span>
                  {l.value} {l.unit || ''}
                </span>
                <span className="text-muted-slate"> · {l.event_date || 'undated'}</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenDocument(l.document_id, l.source_page)}
                className="btn-ios-soft shrink-0 px-2.5 py-1 min-h-[28px]"
              >
                p.{l.source_page}
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          )}
        />

        <SectionList
          title={`New Conditions (${diff.new_conditions?.length || 0})`}
          items={diff.new_conditions || []}
          renderRow={(c) => (
            <div className="flex items-center justify-between gap-2 text-xs min-w-0">
              <span className="min-w-0 break-words">
                <strong className="text-ink">{c.name}</strong> · {c.event_date || 'undated'}
              </span>
              <button
                type="button"
                onClick={() => onOpenDocument(c.document_id, c.source_page)}
                className="btn-ios-soft shrink-0 px-2.5 py-1 min-h-[28px]"
              >
                p.{c.source_page}
              </button>
            </div>
          )}
        />

        <SectionList
          title={`Procedures & Allergies (${(diff.new_procedures?.length || 0) + (diff.allergy_updates?.length || 0)})`}
          items={[...(diff.new_procedures || []), ...(diff.allergy_updates || [])]}
          renderRow={(x) => (
            <div className="flex items-center justify-between gap-2 text-xs min-w-0">
              <span className="min-w-0 break-words">
                <strong className="text-ink">{x.name}</strong> · {x.event_date || 'undated'}
              </span>
              <button
                type="button"
                onClick={() => onOpenDocument(x.document_id, x.source_page)}
                className="btn-ios-soft shrink-0 px-2.5 py-1 min-h-[28px]"
              >
                p.{x.source_page}
              </button>
            </div>
          )}
        />
      </div>
    </div>
  )
}

function SectionList({ title, items, renderRow }) {
  return (
    <div className="daylight-card p-5 space-y-3 min-w-0">
      <h3 className="font-display text-sm font-bold text-primary-navy">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-slate">No differences recorded in this section.</p>
      ) : (
        <ul className="space-y-2.5 divide-y divide-warm-border">
          {items.map((item, idx) => (
            <li key={idx} className="pt-2.5 first:pt-0">
              {renderRow(item)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
