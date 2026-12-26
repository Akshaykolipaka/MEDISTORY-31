import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TrendingUp } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { apiRequest } from '../../lib/api'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { LabTrendChart, buildLabTrendSeries } from '../../components/doctor/LabTrendChart'
import { filterFactsFromProcessedDocuments } from '../../lib/clinicalScope'

export function LabTrendsPage() {
  const navigate = useNavigate()
  const [facts, setFacts] = useState([])
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadRecord = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/me/record')
      setDocuments(res.documents || [])
      if (Array.isArray(res.facts) && res.facts.length > 0) {
        setFacts(res.facts)
      } else if (res.patient?.id) {
        const tl = await apiRequest(`/patients/${res.patient.id}/timeline?limit=200`).catch(() => ({}))
        setFacts(
          [
            ...(tl.dated || []),
            ...(tl.date_unknown || []),
            ...(tl.items || []),
          ]
            .filter((item) => item.entry_type === 'fact' || (item.entry_type !== 'visit' && item.category))
            .map((item) => item.fact || item)
        )
      } else {
        setFacts([])
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRecord()
  }, [])

  const labs = filterFactsFromProcessedDocuments(facts, documents).filter((f) =>
    ['lab', 'observation', 'vital'].includes(String(f.category || '').toLowerCase())
  )
  const series = buildLabTrendSeries(labs)

  return (
    <AppShell
      title="Lab Trends"
      subtitle="Track how your lab values and vitals change across uploaded reports"
      navItems={PATIENT_NAV}
    >
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadRecord} />
      ) : series.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No lab trends yet"
          description="A trend appears once the same lab value or vital is recorded on at least two different dates across your uploaded reports."
          actionLabel="Upload a report"
          onAction={() => navigate('/patient/documents')}
        />
      ) : (
        <div className="space-y-5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-secondary-navy">
            <TrendingUp className="h-4 w-4 text-primary-navy" />
            <span>{series.length} {series.length === 1 ? 'trend' : 'trends'} from your reports</span>
          </div>
          <LabTrendChart labs={labs} />
        </div>
      )}
    </AppShell>
  )
}
