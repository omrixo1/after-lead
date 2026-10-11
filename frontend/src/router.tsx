import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { AcceptInvitePage } from '@/pages/invite/AcceptInvitePage'
import { LoginPage } from '@/pages/LoginPage'
import { PlatformAdminsPage } from '@/pages/platform/PlatformAdminsPage'
import { PlatformAuditPage } from '@/pages/platform/PlatformAuditPage'
import { PlatformHomeRedirect, PlatformShell } from '@/pages/platform/PlatformShell'
import { WelcomePage } from '@/pages/WelcomePage'

const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))

function AuthProviderLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}

function HomeRedirect() {
  const { user, status } = useAuth()
  if (status === 'loading') return <PageLogoLoader variant="screen" />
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
          <Suspense
            fallback={
              <div className="flex min-h-svh items-center justify-center bg-[#080808] text-white/60">
                Connexion Google…
              </div>
            }
          >
            <GoogleCallbackPage />
          </Suspense>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/no-workspace',
            element: (
              <Suspense fallback={<PageLogoLoader variant="screen" />}>
                <NoWorkspacePage />
              </Suspense>
            ),
          },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app',
            element: <AppShell />,
            children: [{ index: true, element: <WelcomePage /> }],
          },
          {
            path: '/platform',
            element: <PlatformShell />,
            children: [
              { index: true, element: <PlatformHomeRedirect /> },
              { path: 'admins', element: <PlatformAdminsPage /> },
              { path: 'audit', element: <PlatformAuditPage /> },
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
