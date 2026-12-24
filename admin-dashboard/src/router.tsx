import { lazy, Suspense, type ReactNode } from 'react'
import { ConfirmProvider } from '@afterlead/ui'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { AcceptInvitePage } from '@/pages/invite/AcceptInvitePage'
import { AdminShell } from '@/pages/AdminShell'
import { LoginPage } from '@/pages/LoginPage'

const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const MerchantsPage = lazy(() =>
  import('@/pages/MerchantsPage').then((m) => ({ default: m.MerchantsPage })),
)
const MerchantDetailPage = lazy(() =>
  import('@/pages/MerchantsPage').then((m) => ({ default: m.MerchantDetailPage })),
)
const MonitoringPage = lazy(() =>
  import('@/pages/MonitoringPage').then((m) => ({ default: m.MonitoringPage })),
)
const PlatformAdminsPage = lazy(() =>
  import('@/pages/platform/PlatformAdminsPage').then((m) => ({ default: m.PlatformAdminsPage })),
)
const PlatformAppDetailPage = lazy(() =>
  import('@/pages/platform/PlatformAppDetailPage').then((m) => ({
    default: m.PlatformAppDetailPage,
  })),
)
const PlatformAppsPage = lazy(() =>
  import('@/pages/platform/PlatformAppsPage').then((m) => ({ default: m.PlatformAppsPage })),
)
const PlatformAuditPage = lazy(() =>
  import('@/pages/platform/PlatformAuditPage').then((m) => ({ default: m.PlatformAuditPage })),
)
const PlatformCompanyPage = lazy(() =>
  import('@/pages/platform/PlatformCompanyPage').then((m) => ({ default: m.PlatformCompanyPage })),
)
const AiPage = lazy(() =>
  import('@/pages/platform/AiPage').then((m) => ({ default: m.AiPage })),
)
const ConnectionRequestsPage = lazy(() =>
  import('@/pages/platform/ConnectionRequestsPage').then((m) => ({
    default: m.ConnectionRequestsPage,
  })),
)
const ConnectionRequestDetailPage = lazy(() =>
  import('@/pages/platform/ConnectionRequestsPage').then((m) => ({
    default: m.ConnectionRequestDetailPage,
  })),
)
const BugReportsPage = lazy(() =>
  import('@/pages/BugReportsPage').then((m) => ({ default: m.BugReportsPage })),
)
const BugReportDetailPage = lazy(() =>
  import('@/pages/BugReportsPage').then((m) => ({ default: m.BugReportDetailPage })),
)

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ShellSkeleton />}>{children}</Suspense>
}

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
          <Lazy>
            <GoogleCallbackPage />
          </Lazy>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AdminShell />,
            children: [
              {
                index: true,
                element: (
                  <Lazy>
                    <DashboardPage />
                  </Lazy>
                ),
              },
              {
                path: 'merchants',
                element: (
                  <Lazy>
                    <MerchantsPage />
                  </Lazy>
                ),
              },
              {
                path: 'merchants/:tenantId',
                element: (
                  <Lazy>
                    <MerchantDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'requests',
                element: (
                  <Lazy>
                    <ConnectionRequestsPage />
                  </Lazy>
                ),
              },
              {
                path: 'requests/:requestId',
                element: (
                  <Lazy>
                    <ConnectionRequestDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'integrations',
                element: (
                  <Lazy>
                    <PlatformAppsPage />
                  </Lazy>
                ),
              },
              {
                path: 'integrations/:provider',
                element: (
                  <Lazy>
                    <PlatformAppDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'monitoring',
                element: (
                  <Lazy>
                    <MonitoringPage />
                  </Lazy>
                ),
              },
              {
                path: 'bug-reports',
                element: (
                  <Lazy>
                    <BugReportsPage />
                  </Lazy>
                ),
              },
              {
                path: 'bug-reports/:idOrRef',
                element: (
                  <Lazy>
                    <BugReportDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'admins',
                element: (
                  <Lazy>
                    <PlatformAdminsPage />
                  </Lazy>
                ),
              },
              {
                path: 'audit',
                element: (
                  <Lazy>
                    <PlatformAuditPage />
                  </Lazy>
                ),
              },
              {
                path: 'settings/company',
                element: (
                  <Lazy>
                    <PlatformCompanyPage />
                  </Lazy>
                ),
              },
              {
                path: 'ai',
                element: (
                  <Lazy>
                    <AiPage />
                  </Lazy>
                ),
              },
            ],
          },
          { path: '*', element: <HomeRedirect /> },
        ],
      },
    ],
  },
])

export default function App() {
  return (
    <ConfirmProvider>
      <RouterProvider router={router} />
    </ConfirmProvider>
  )
}
