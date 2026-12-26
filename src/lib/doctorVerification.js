export function normalizeDoctorVerificationStatus(profile) {
  if (!profile || profile.role !== 'doctor') return 'verified'
  const status = String(profile.verification_status || 'verified').toLowerCase()
  if (status === 'pending' || status === 'rejected' || status === 'verified') return status
  return 'verified'
}

export function doctorVerificationNotice(profile) {
  const status = normalizeDoctorVerificationStatus(profile)
  if (status === 'pending') {
    return {
      status,
      title: 'Account pending admin verification',
      message:
        'Your clinician account is pending admin verification. You can sign in, but patient records stay locked until an administrator approves your account.',
    }
  }
  if (status === 'rejected') {
    return {
      status,
      title: 'Account not approved',
      message:
        'Your clinician account was rejected by an administrator. Patient records remain locked. Contact an administrator if you believe this is a mistake.',
    }
  }
  return null
}

export function isDoctorClinicallyBlocked(profile) {
  return Boolean(doctorVerificationNotice(profile))
}
