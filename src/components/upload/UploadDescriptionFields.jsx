import { Calendar, Sparkles, Stethoscope } from 'lucide-react'

export const BODY_AREA_PILLS = [
  { id: 'heart', label: 'Heart & Vessels' },
  { id: 'lungs', label: 'Lungs & Airways' },
  { id: 'neuro', label: 'Brain & Nerves' },
  { id: 'skeletal', label: 'Skeleton & Joints' },
  { id: 'metabolic', label: 'Liver & Metabolic' },
  { id: 'renal', label: 'Kidneys & Renal' },
  { id: 'endocrine', label: 'Thyroid & Endocrine' },
]

export const EMPTY_UPLOAD_META = {
  problemDescription: '',
  affectedBodyParts: [],
  documentDate: '',
}

const PART_LABELS = {
  heart: 'Heart & Vessels',
  lungs: 'Lungs & Airways',
  brain: 'Brain & Nerves',
  neuro: 'Brain & Nerves',
  nerves: 'Brain & Nerves',
  bones: 'Skeleton & Joints',
  skeletal: 'Skeleton & Joints',
  skeleton: 'Skeleton & Joints',
  liver: 'Liver & Metabolic',
  pancreas: 'Liver & Metabolic',
  stomach: 'Liver & Metabolic',
  metabolic: 'Liver & Metabolic',
  kidneys: 'Kidneys & Renal',
  renal: 'Kidneys & Renal',
  thyroid: 'Thyroid & Endocrine',
  endocrine: 'Thyroid & Endocrine',
}

export function formatBodyPartLabel(part) {
  if (!part) return ''
  const key = String(part).trim().toLowerCase()
  return PART_LABELS[key] || part
}

export function appendUploadMetadata(formData, meta = {}) {
  const desc = String(meta.problemDescription || '').trim()
  const parts = Array.isArray(meta.affectedBodyParts)
    ? meta.affectedBodyParts.filter(Boolean)
    : []
  const docDate = String(meta.documentDate || '').trim()
  if (desc) formData.append('problem_description', desc)
  if (parts.length > 0) formData.append('affected_body_part', parts.join(','))
  if (docDate) formData.append('document_date', docDate)
  return formData
}

export function UploadDescriptionFields({
  value = EMPTY_UPLOAD_META,
  onChange,
  disabled = false,
  compact = false,
}) {
  const current = {
    problemDescription: value?.problemDescription || '',
    affectedBodyParts: Array.isArray(value?.affectedBodyParts) ? value.affectedBodyParts : [],
    documentDate: value?.documentDate || '',
  }

  const togglePart = (partId) => {
    const exists = current.affectedBodyParts.includes(partId)
    const nextParts = exists
      ? current.affectedBodyParts.filter((id) => id !== partId)
      : [...current.affectedBodyParts, partId]
    onChange?.({ ...current, affectedBodyParts: nextParts })
  }

  return (
    <div
      data-testid="upload-description-fields"
      className={`rounded-2xl border border-[#1525A8]/15 bg-[#FAF6E6]/90 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1525A8]/10 text-[#1525A8]">
            <Stethoscope className="h-3.5 w-3.5" />
          </div>
          <div>
            <h3 className="font-display text-xs sm:text-sm font-bold text-[#141748]">
              What is this report about?
            </h3>
            <p className="text-[11px] text-[#535775]">
              Helps map this report immediately onto the 3D Body Model &amp; Timeline.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#1525A8]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#1525A8]">
          <Sparkles className="h-3 w-3" />
          Auto-maps to 3D Body
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <div>
          <label className="block text-[11px] font-semibold text-[#141748] mb-1">
            Describe the problem or condition
          </label>
          <textarea
            rows={compact ? 2 : 2}
            disabled={disabled}
            value={current.problemDescription}
            onChange={(e) => onChange?.({ ...current, problemDescription: e.target.value })}
            placeholder="e.g. Chest tightness & high BP, right knee pain, thyroid follow-up, migraine..."
            className="w-full rounded-xl border border-[#D4CCB0] bg-white px-3 py-2 text-xs text-[#141748] placeholder:text-[#535775]/65 focus:border-[#1525A8] focus:outline-none focus:ring-2 focus:ring-[#1525A8]/15 disabled:opacity-60 resize-none"
          />
        </div>

        <div>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-[#141748] mb-1">
            <Calendar className="h-3 w-3 text-[#1525A8]" />
            Report Date <span className="font-normal text-[#535775]">(optional)</span>
          </label>
          <input
            type="date"
            disabled={disabled}
            value={current.documentDate}
            onChange={(e) => onChange?.({ ...current, documentDate: e.target.value })}
            className="w-full rounded-xl border border-[#D4CCB0] bg-white px-3 py-2 text-xs text-[#141748] focus:border-[#1525A8] focus:outline-none focus:ring-2 focus:ring-[#1525A8]/15 disabled:opacity-60 min-h-[38px]"
          />
          <p className="mt-1 text-[10px] text-[#535775]">
            Leave blank to auto-detect from PDF.
          </p>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
          <span className="text-[11px] font-semibold text-[#141748]">
            Affected Body Area <span className="font-normal text-[#535775]">(optional)</span>
          </span>
          <span className="text-[10px] text-[#535775]">
            Also auto-detected from your description
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BODY_AREA_PILLS.map((pill) => {
            const active = current.affectedBodyParts.includes(pill.id)
            return (
              <button
                key={pill.id}
                type="button"
                disabled={disabled}
                onClick={() => togglePart(pill.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all border ${
                  active
                    ? 'border-[#1525A8] bg-[#1525A8] text-white shadow-sm'
                    : 'border-[#D4CCB0] bg-white text-[#141748] hover:border-[#1525A8]/45 hover:bg-[#1525A8]/5'
                } disabled:opacity-50`}
              >
                {pill.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
