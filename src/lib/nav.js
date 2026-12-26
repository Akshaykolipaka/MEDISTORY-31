import {
  LayoutDashboard,
  Stethoscope,
  Users,
  KeyRound,
  ClipboardList,
  FolderKanban,
  ShieldCheck,
  Clock,
  FileText,
  FileUp,
  MessageSquare,
  QrCode,
  UserCheck,
  AlertTriangle,
  TrendingUp,
} from 'lucide-react'

export const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/doctors', label: 'Doctors', icon: Stethoscope },
  { to: '/admin/patients', label: 'Patients', icon: Users },
  { to: '/admin/access', label: 'Access Control', icon: KeyRound },
  { to: '/admin/audit', label: 'Audit Logs', icon: ClipboardList },
]

export const DOCTOR_NAV = [
  { to: '/doctor', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/doctor/history', label: 'History', icon: Clock },
  { to: '/doctor/upload', label: 'Upload & Review', icon: FileUp },
]

export const PATIENT_NAV = [
  { to: '/patient', label: 'Dashboard', icon: LayoutDashboard, end: true, section: 'My Health' },
  { to: '/patient/history', label: 'My History', icon: Clock, section: 'My Health' },
  { to: '/patient/trends', label: 'Lab Trends', icon: TrendingUp, section: 'My Health' },
  { to: '/patient/chat', label: 'Ask AI', icon: MessageSquare, section: 'Records & AI' },
  { to: '/patient/documents', label: 'My Documents', icon: FileText, section: 'Records & AI' },
  { to: '/patient/medistory-id', label: 'MedistoryID', icon: QrCode, section: 'Sharing & Account' },
  { to: '/patient/access', label: 'Doctor Access', icon: ShieldCheck, section: 'Sharing & Account' },
  { to: '/patient/profile', label: 'Profile', icon: UserCheck, section: 'Sharing & Account' },
]

export function groupNavItems(navItems = []) {
  const groups = []
  for (const item of Array.isArray(navItems) ? navItems : []) {
    const section = item?.section || ''
    const last = groups[groups.length - 1]
    if (!last || last.section !== section) {
      groups.push({ section, items: [item] })
    } else {
      last.items.push(item)
    }
  }
  return groups
}
