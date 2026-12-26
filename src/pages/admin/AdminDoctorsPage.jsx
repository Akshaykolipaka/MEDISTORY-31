import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, Plus, Stethoscope } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { ADMIN_NAV } from '../../lib/nav'
import { apiRequest } from '../../lib/api'
import { useToast } from '../../context/ToastContext'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'verified', label: 'Verified' },
  { id: 'rejected', label: 'Rejected' },
]

function verificationBadgeClass(status) {
  if (status === 'pending') return 'bg-soft-yellow/70 text-primary-navy'
  if (status === 'rejected') return 'bg-alert-red/12 text-alert-red'
  return 'bg-sage/25 text-success-green'
}

function verificationLabel(status) {
  if (status === 'pending') return 'Pending'
  if (status === 'rejected') return 'Rejected'
  return 'Verified'
}

export function AdminDoctorsPage() {
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [specialty, setSpecialty] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [actingId, setActingId] = useState('')
  const toast = useToast()

  const loadDoctors = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await apiRequest('/admin/doctors')
      setDoctors(data.items || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDoctors()
  }, [])

  const visibleDoctors = useMemo(() => {
    if (statusFilter === 'all') return doctors
    return doctors.filter((doc) => (doc.verification_status || 'verified') === statusFilter)
  }, [doctors, statusFilter])

  const handleCreate = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setInviteLink('')
    try {
      const res = await apiRequest('/admin/doctors', {
        method: 'POST',
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          specialty: specialty.trim() || null,
          redirect_to: `${window.location.origin}/accept-invitation`,
        },
      })
      setInviteLink(res.invite_link || '')
      setFullName('')
      setEmail('')
      setSpecialty('')
      toast.success('Doctor invitation created.')
      await loadDoctors()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const copyInvite = async () => {
    if (!inviteLink) return
    await navigator.clipboard.writeText(inviteLink)
    setCopied(true)
    toast.success('Invite link copied to clipboard.')
    setTimeout(() => setCopied(false), 2000)
  }

  const updateVerification = async (doctorId, action) => {
    setActingId(doctorId)
    try {
      await apiRequest(`/admin/doctors/${doctorId}/verification`, {
        method: 'PATCH',
        body: { action },
      })
      toast.success(action === 'approve' ? 'Doctor approved.' : 'Doctor rejected.')
      await loadDoctors()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setActingId('')
    }
  }

  return (
    <AppShell
      title="Doctors"
      subtitle="Invite clinicians, review self-registered accounts, and manage verification"
      navItems={ADMIN_NAV}
    >
      <div className="grid gap-6 lg:grid-cols-12 min-w-0">
        <section className="lg:col-span-4 daylight-card p-4 sm:p-6 h-fit min-w-0">
          <h2 className="font-display text-base font-bold text-primary-navy">Invite Doctor</h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
              <label htmlFor="doc-name" className="block text-xs font-medium text-ink mb-1">
                Full name
              </label>
              <input
                id="doc-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Meera Nair"
                className="input-ios"
              />
            </div>
            <div>
              <label htmlFor="doc-email" className="block text-xs font-medium text-ink mb-1">
                Email
              </label>
              <input
                id="doc-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="doctor@hospital.demo"
                className="input-ios"
              />
            </div>
            <div>
              <label htmlFor="doc-spec" className="block text-xs font-medium text-ink mb-1">
                Specialty
              </label>
              <input
                id="doc-spec"
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Internal Medicine"
                className="input-ios"
              />
            </div>
            <button type="submit" disabled={submitting} className="btn-ios-primary w-full">
              <Plus className="h-4 w-4" />
              {submitting ? 'Creating invite...' : 'Create Doctor Invite'}
            </button>
          </form>

          {inviteLink && (
            <div className="mt-5 rounded-card border border-soft-lavender bg-pale-lavender p-4 space-y-2.5">
              <p className="text-xs font-semibold text-primary-navy">Set-password Invite Link</p>
              <p className="text-[11px] text-muted-slate break-all">{inviteLink}</p>
              <button type="button" onClick={copyInvite} className="btn-ios-primary px-4 py-1.5 min-h-[36px] text-xs">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Invite Link'}
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-8 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  statusFilter === item.id
                    ? 'bg-[#1525A8] text-[#F6F2DF]'
                    : 'bg-white/90 text-primary-navy border border-[#DCD5B9]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadDoctors} />
          ) : visibleDoctors.length === 0 ? (
            <EmptyState
              icon={Stethoscope}
              title={doctors.length === 0 ? 'No doctors invited yet' : 'No doctors match this filter'}
              description={
                doctors.length === 0
                  ? 'Use the form on the left to invite your first clinician.'
                  : 'Try another verification filter to see the rest of the roster.'
              }
            />
          ) : (
            <div className="daylight-card overflow-hidden">
              <div className="divide-y divide-warm-border">
                {visibleDoctors.map((doc) => {
                  const status = doc.verification_status || 'verified'
                  return (
                    <div key={doc.id} className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 hover:bg-warm-canvas/60 min-w-0">
                      <div className="min-w-0">
                        <p className="font-semibold text-primary-navy break-anywhere">{doc.full_name}</p>
                        <p className="text-xs text-muted-slate filename-text">
                          {doc.email} · {doc.specialty || 'General'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${verificationBadgeClass(status)}`}>
                          {verificationLabel(status)}
                        </span>
                        <span className="inline-flex rounded-full bg-sage/25 px-3 py-1 text-xs font-semibold text-success-green">
                          {doc.is_active ? 'Active' : 'Disabled'}
                        </span>
                        {status !== 'verified' && (
                          <button
                            type="button"
                            disabled={actingId === doc.id}
                            onClick={() => updateVerification(doc.id, 'approve')}
                            className="btn-ios-primary px-3 py-2 min-h-[40px] text-xs"
                          >
                            Approve
                          </button>
                        )}
                        {status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={actingId === doc.id}
                            onClick={() => updateVerification(doc.id, 'reject')}
                            className="btn-ios-secondary px-3 py-2 min-h-[40px] text-xs"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}
