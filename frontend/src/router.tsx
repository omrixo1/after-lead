import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { AcceptTeamInvitePage } from '@/pages/invite/AcceptTeamInvitePage'
import { LoginPage } from '@/pages/LoginPage'
import { TenantAppDetailPage } from '@/pages/app/TenantAppDetailPage'
import { TenantAppsPage } from '@/pages/app/TenantAppsPage'
import { ConfirmationPage } from '@/pages/orders/ConfirmationPage'
import { ManifestsPage } from '@/pages/orders/ManifestsPage'
import { OrdersPage } from '@/pages/orders/OrdersPage'
import { ReturnsPage } from '@/pages/orders/ReturnsPage'
import { ProductsPage } from '@/pages/products/ProductsPage'
import {
  SettingsLayout,
  SettingsProfilePage,
  SettingsTeamPage,
} from '@/pages/settings/SettingsPage'
import { UseAdminPortalPage } from '@/pages/UseAdminPortalPage'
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
  if (status === 'loading') return <ShellSkeleton />
  if (isPlatformUser(user)) return <Navigate to="/use-admin-portal" replace />
  return <Navigate to={homePathForUser(user)} replace />
}

const router = createBrowserRouter([
  {
    element: <AuthProviderLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/invite/team', element: <AcceptTeamInvitePage /> },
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
            path: '/no-workspace',
            element: (
              <Suspense fallback={<ShellSkeleton />}>
                <NoWorkspacePage />
              </Suspense>
            ),
          },
          { path: '/use-admin-portal', element: <UseAdminPortalPage /> },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app',
            element: <AppShell />,
            children: [
              { index: true, element: <WelcomePage /> },
              { path: 'orders', element: <OrdersPage /> },
              { path: 'orders/confirmation', element: <ConfirmationPage /> },
              { path: 'orders/returns', element: <ReturnsPage /> },
              { path: 'orders/manifests', element: <ManifestsPage /> },
              { path: 'products', element: <ProductsPage /> },
              { path: 'apps', element: <TenantAppsPage /> },
              { path: 'apps/:provider', element: <TenantAppDetailPage /> },
              {
                path: 'settings',
                element: <SettingsLayout />,
                children: [
                  { path: 'profil', element: <SettingsProfilePage /> },
                  { path: 'equipe', element: <SettingsTeamPage /> },
                ],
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
  return <RouterProvider router={router} />
}
