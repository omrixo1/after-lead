import { Navigate, Route, Routes } from 'react-router-dom'

import { useAuth } from '@/auth/AuthProvider'
import { AppShell } from '@/components/layout/AppShell'
import { AiPage } from '@/pages/AiPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginPage } from '@/pages/LoginPage'
import { TenantsPage } from '@/pages/TenantsPage'
import { UsersPage } from '@/pages/UsersPage'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth()
  if (!token || !user?.isSuperAdmin) {
    return <Navigate to="/login" replace />
  }
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="tenants" element={<TenantsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="ai" element={<AiPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
