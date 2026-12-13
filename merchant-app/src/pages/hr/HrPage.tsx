import { Navigate } from 'react-router-dom'

import { HR_HOME_PATH } from '@/lib/hr-features'

export { HrEmployeesPage } from '@/pages/hr/HrEmployeesPage'
export { HrLeavesPage } from '@/pages/hr/HrLeavesPage'
export { HrPresencePage } from '@/pages/hr/HrPresencePage'
export { HrPayrollPage } from '@/pages/hr/HrPayrollPage'
export { HrSettingsPage } from '@/pages/hr/HrSettingsPage'

export function HrPage() {
  return <Navigate to={HR_HOME_PATH} replace />
}