import { useEffect, useState } from 'react'
import { ClipboardList, Download, Search } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { ADMIN_NAV } from '../../lib/nav'
import { apiDownload, apiRequest } from '../../lib/api'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { useToast } from '../../context/ToastContext'
import { DatePicker } from '../../components/ui/DatePicker'

const ACTION_TYPES = [
  { id: '', label: 'All actions' },
  { id: 'admin.', label: 'Admin' },
  { id: 'auth.', label: 'Auth' },
  { id: 'patient.', label: 'Patient' },
  { id: 'record.', label: 'Record' },
  { id: 'document', label: 'Document' },
  { id: 'access', label: 'Access' },
]

function buildAuditQuery({ search, action, dateFrom, dateTo, format }) {
  const params = new URLSearchParams()
  if (search.trim()) params.set('q', search.trim())
  if (action) params.set('action', action)
  if (dateFrom) params.set('from', dateFrom)
  if (dateTo) params.set('to', dateTo)
  if (format) params.set('format', format)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState([])
  const [search, setSearch] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()

  const currentFilters = { search, action: actionFilter, dateFrom, dateTo }

  const loadLogs = async (filters = currentFilters) => {
    setLoading(true)
    setError('')
    try {
      const data = await apiRequest(`/admin/audit${buildAuditQuery(filters)}`)
      setLogs(data.items || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLogs({ search: '', action: '', dateFrom: '', dateTo: '' })
  }, [])

  const handleExport = async () => {
    setExporting(true)
    try {
      await apiDownload(
        `/admin/audit${buildAuditQuery({ ...currentFilters, format: 'csv' })}`,
        `medistory-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`
      )
      toast.success('Audit CSV downloaded.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <AppShell
      title="Audit Logs"
      subtitle="Immutable trail of sensitive actions (clinical values excluded)"
      navItems={ADMIN_NAV}
    >
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            loadLogs(currentFilters)
          }}
          className="daylight-card p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 min-w-0">
            <div className="relative flex-1 min-w-0 w-full">
              <Search className="h-4 w-4 text-muted-slate absolute left-4 top-3.5" />
              <input
                type="search"
                aria-label="Search audit logs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actor, target, or details..."
                className="w-full min-w-0 rounded-full bg-white/90 pl-10 pr-4 py-2.5 min-h-[42px] text-sm shadow-card"
              />
            </div>
            <select
              aria-label="Filter by action type"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="input-ios w-full sm:w-auto sm:min-w-[160px]"
            >
              {ACTION_TYPES.map((item) => (
                <option key={item.id || 'all'} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-end gap-3 min-w-0">
            <div className="min-w-0">
              <label htmlFor="audit-from" className="block text-xs font-medium text-ink mb-1">
                From
              </label>
              <DatePicker
                id="audit-from"
                aria-label="From date"
                placeholder="From date"
                value={dateFrom}
                onChange={(iso) => setDateFrom(iso)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="audit-to" className="block text-xs font-medium text-ink mb-1">
                To
              </label>
              <DatePicker
                id="audit-to"
                aria-label="To date"
                placeholder="To date"
                value={dateTo}
                onChange={(iso) => setDateTo(iso)}
              />
            </div>
            <button type="submit" className="btn-ios-primary w-full sm:w-auto px-6">
              Filter
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="btn-ios-secondary w-full sm:w-auto px-5"
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        </form>

        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadLogs(currentFilters)} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No audit events match this filter"
            description="Sensitive actions will appear here automatically."
          />
        ) : (
          <div className="daylight-card overflow-hidden">
            <div className="divide-y divide-soft-lavender/45">
              {logs.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 hover:bg-warm-canvas/60 text-sm min-w-0">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-mono text-xs font-semibold text-primary-navy break-anywhere">{row.action}</p>
                    <p className="text-xs text-muted-slate break-anywhere">
                      {row.actor?.full_name || 'System'} ({row.actor?.role || 'public'}) · {row.resource_type}
                      {row.resource_id ? ` (${row.resource_id.slice(0, 8)})` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-muted-slate break-anywhere">
                    {new Date(row.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  )
}
