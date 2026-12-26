import { useEffect, useState } from 'react'
import { Check, Edit3, Save, UserCheck, X } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { apiRequest } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

export function ProfilePage() {
  const { profile } = useAuth()
  const toast = useToast()
  const [patient, setPatient] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    sex: '',
    date_of_birth: '',
    blood_group: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
  })

  const syncForm = (p) => {
    setForm({
      sex: p?.sex ? (p.sex.toLowerCase().startsWith('f') ? 'Female' : p.sex.toLowerCase().startsWith('m') ? 'Male' : p.sex) : '',
      date_of_birth: p?.date_of_birth || '',
      blood_group: p?.blood_group || '',
      emergency_contact_name: p?.emergency_contact_name || '',
      emergency_contact_phone: p?.emergency_contact_phone || '',
    })
  }

  const loadProfile = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/me/record')
      setPatient(res.patient)
      syncForm(res.patient)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProfile()
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    const payload = {
      sex: form.sex || null,
      date_of_birth: form.date_of_birth || null,
      blood_group: form.blood_group || null,
      emergency_contact_name: form.emergency_contact_name.trim() || null,
      emergency_contact_phone: form.emergency_contact_phone.trim() || null,
    }
    try {
      let updatedPatient = null
      try {
        const res = await apiRequest('/me/patient', {
          method: 'PATCH',
          body: payload,
        })
        updatedPatient = res?.patient || { ...patient, ...payload }
      } catch (apiErr) {
        // Fallback to direct Supabase update if backend deploy is still propagating
        if (supabase && patient?.id && (apiErr?.status === 404 || apiErr?.status === 405)) {
          const { data, error: sbErr } = await supabase
            .from('patients')
            .update(payload)
            .eq('id', patient.id)
            .select()
            .single()
          if (sbErr) throw apiErr
          updatedPatient = data || { ...patient, ...payload }
        } else {
          throw apiErr
        }
      }
      setPatient(updatedPatient)
      syncForm(updatedPatient)
      setEditing(false)
      toast.success('Profile updated! Your 3D anatomy & MedistoryID QR now reflect your details.')
    } catch (err) {
      toast.error(err.message || 'Could not save profile changes.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell
      title="My Profile"
      subtitle="Personal health demographics & emergency contact (used for your 3D body model & MedistoryID)"
      navItems={PATIENT_NAV}
    >
      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadProfile} />
      ) : (
        <div className="daylight-card relative overflow-hidden p-6 max-w-2xl space-y-5">
          <DaylightWaveBackdrop variant="lavender" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-pale-lavender text-secondary-navy">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-primary-navy break-anywhere">{patient?.full_name}</h2>
                <p className="text-xs text-muted-slate filename-text">{profile?.email}</p>
              </div>
            </div>

            {!editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="btn-ios-primary px-4 py-2 min-h-[36px] text-xs"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            )}
          </div>

          {!editing ? (
            <dl className="relative z-10 grid gap-4 sm:grid-cols-2 text-sm">
              <div className="rounded-[18px] bg-[#F4F2FE]/90 p-4">
                <dt className="text-xs text-muted-slate">Patient Code</dt>
                <dd className="font-mono font-semibold text-primary-navy mt-0.5">{patient?.patient_code}</dd>
              </div>
              <div className="rounded-[18px] bg-[#F4F2FE]/90 p-4">
                <dt className="text-xs text-muted-slate">Gender (3D Anatomy Model)</dt>
                <dd className="font-semibold text-ink mt-0.5">
                  {patient?.sex || 'Not set — click Edit Profile'}
                </dd>
              </div>
              <div className="rounded-[18px] bg-[#F4F2FE]/90 p-4">
                <dt className="text-xs text-muted-slate">Date of Birth</dt>
                <dd className="font-semibold text-ink mt-0.5">{patient?.date_of_birth || 'Not set'}</dd>
              </div>
              <div className="rounded-[18px] bg-[#F4F2FE]/90 p-4">
                <dt className="text-xs text-muted-slate">Blood Group</dt>
                <dd className="font-semibold text-ink mt-0.5">{patient?.blood_group || 'Not set'}</dd>
              </div>
              <div className="sm:col-span-2 rounded-[18px] bg-[#F4F2FE]/90 p-4">
                <dt className="text-xs text-muted-slate">Emergency Contact</dt>
                <dd className="font-semibold text-ink mt-0.5">
                  {patient?.emergency_contact_name || 'Not set'} ({patient?.emergency_contact_phone || '—'})
                </dd>
              </div>
            </dl>
          ) : (
            <form onSubmit={handleSave} className="relative z-10 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Gender segmented selector */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-primary-navy">
                    Gender <span className="font-normal text-muted-slate">(sets your 3D body model)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Male', 'Female'].map((option) => {
                      const active = form.sex === option
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, sex: option }))}
                          aria-pressed={active}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                            active
                              ? 'border-[#1525A8] bg-[#1525A8] text-[#F6F2DF] shadow-sm'
                              : 'border-[#DCD5B9] bg-[#FFFDF5] text-[#11163A] hover:border-[#1525A8]/50'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                          {option}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Blood Group */}
                <div className="space-y-1.5">
                  <label htmlFor="profile-blood-group" className="block text-xs font-semibold text-primary-navy">
                    Blood Group
                  </label>
                  <select
                    id="profile-blood-group"
                    value={form.blood_group}
                    onChange={(e) => setForm((prev) => ({ ...prev, blood_group: e.target.value }))}
                    className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] px-3 py-2.5 text-sm text-ink focus:border-[#1525A8] focus:outline-none"
                  >
                    <option value="">Select blood group</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date of Birth */}
                <div className="space-y-1.5">
                  <label htmlFor="profile-dob" className="block text-xs font-semibold text-primary-navy">
                    Date of Birth
                  </label>
                  <input
                    id="profile-dob"
                    type="date"
                    value={form.date_of_birth}
                    onChange={(e) => setForm((prev) => ({ ...prev, date_of_birth: e.target.value }))}
                    className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] px-3 py-2.5 text-sm text-ink focus:border-[#1525A8] focus:outline-none"
                  />
                </div>

                {/* Emergency Contact Name */}
                <div className="space-y-1.5">
                  <label htmlFor="profile-ec-name" className="block text-xs font-semibold text-primary-navy">
                    Emergency Contact Name
                  </label>
                  <input
                    id="profile-ec-name"
                    type="text"
                    placeholder="e.g. Priya Kolipaka"
                    value={form.emergency_contact_name}
                    onChange={(e) => setForm((prev) => ({ ...prev, emergency_contact_name: e.target.value }))}
                    className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] px-3 py-2.5 text-sm text-ink focus:border-[#1525A8] focus:outline-none"
                  />
                </div>

                {/* Emergency Contact Phone */}
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="profile-ec-phone" className="block text-xs font-semibold text-primary-navy">
                    Emergency Contact Phone
                  </label>
                  <input
                    id="profile-ec-phone"
                    type="tel"
                    placeholder="e.g. +91 98765 43210"
                    value={form.emergency_contact_phone}
                    onChange={(e) => setForm((prev) => ({ ...prev, emergency_contact_phone: e.target.value }))}
                    className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] px-3 py-2.5 text-sm text-ink focus:border-[#1525A8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    syncForm(patient)
                    setEditing(false)
                  }}
                  className="btn-ios-secondary px-4 py-2 min-h-[38px] text-xs"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-ios-primary px-5 py-2 min-h-[38px] text-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </AppShell>
  )
}
