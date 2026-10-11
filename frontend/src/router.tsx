import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { AuthProvider } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { LoginPage } from '@/pages/LoginPage'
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

const router = createBrowserRouter([
  {
    element: <AuthProviderLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/login', element: <LoginPage /> },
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
          {
            path: '/',
            element: <AppShell />,
            children: [
              { index: true, element: <WelcomePage /> },
              { path: '*', element: <Navigate to="/" replace /> },
            ],
          },
        ],
      },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
