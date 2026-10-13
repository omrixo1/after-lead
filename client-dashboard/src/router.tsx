import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { AcceptInvitePage } from '@/pages/invite/AcceptInvitePage'
import { AdminShell } from '@/pages/AdminShell'
import { DashboardPage } from '@/pages/DashboardPage'
import { MerchantDetailPage, MerchantsPage } from '@/pages/MerchantsPage'
import { MonitoringPage } from '@/pages/MonitoringPage'
import { LoginPage } from '@/pages/LoginPage'
import { PlatformAdminsPage } from '@/pages/platform/PlatformAdminsPage'
import { PlatformAppDetailPage } from '@/pages/platform/PlatformAppDetailPage'
import { PlatformAppsPage } from '@/pages/platform/PlatformAppsPage'
import { PlatformAuditPage } from '@/pages/platform/PlatformAuditPage'
import { PlatformCompanyPage } from '@/pages/platform/PlatformCompanyPage'
import {
  ConnectionRequestDetailPage,
  ConnectionRequestsPage,
} from '@/pages/platform/ConnectionRequestsPage'

const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))

function AuthProviderLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}

function HomeRedirect() {
  const { user, status } = useAuth()
  if (status === 'loading') return <ShellSkeleton />
  if (!isPlatformUser(user)) return <Navigate to="/login" replace />
  return <Navigate to={homePathForUser(user)} replace />
}

const router = createBrowserRouter([
  {
    element: <AuthProviderLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/invite/accept', element: <AcceptInvitePage /> },
      {
        path: '/auth/google/callback',
        element: (
          <Suspense fallback={<ShellSkeleton />}>
            <GoogleCallbackPage />
          </Suspense>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AdminShell />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'merchants', element: <MerchantsPage /> },
              { path: 'merchants/:tenantId', element: <MerchantDetailPage /> },
              { path: 'requests', element: <ConnectionRequestsPage /> },
              { path: 'requests/:requestId', element: <ConnectionRequestDetailPage /> },
              { path: 'integrations', element: <PlatformAppsPage /> },
              { path: 'integrations/:provider', element: <PlatformAppDetailPage /> },
              { path: 'monitoring', element: <MonitoringPage /> },
              { path: 'admins', element: <PlatformAdminsPage /> },
              { path: 'audit', element: <PlatformAuditPage /> },
              { path: 'settings/company', element: <PlatformCompanyPage /> },
            ],
          },
          { path: '*', element: <HomeRedirect /> },
        ],
      },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
