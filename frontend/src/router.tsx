import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { AcceptTeamInvitePage } from '@/pages/invite/AcceptTeamInvitePage'
import { LoginPage } from '@/pages/LoginPage'
import { UseAdminPortalPage } from '@/pages/UseAdminPortalPage'
import { WelcomePage } from '@/pages/WelcomePage'

const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))
const OrdersPage = lazy(() =>
  import('@/pages/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
)
const ConfirmationPage = lazy(() =>
  import('@/pages/orders/ConfirmationPage').then((m) => ({ default: m.ConfirmationPage })),
)
const ReturnsPage = lazy(() =>
  import('@/pages/orders/ReturnsPage').then((m) => ({ default: m.ReturnsPage })),
)
const ManifestsPage = lazy(() =>
  import('@/pages/orders/ManifestsPage').then((m) => ({ default: m.ManifestsPage })),
)
const ProductsPage = lazy(() =>
  import('@/pages/products/ProductsPage').then((m) => ({ default: m.ProductsPage })),
)
const ProductDetailPage = lazy(() =>
  import('@/pages/products/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })),
)
const UnmappedProductsPage = lazy(() =>
  import('@/pages/products/UnmappedProductsPage').then((m) => ({ default: m.UnmappedProductsPage })),
)
const TenantAppsPage = lazy(() =>
  import('@/pages/app/TenantAppsPage').then((m) => ({ default: m.TenantAppsPage })),
)
const TenantAppDetailPage = lazy(() =>
  import('@/pages/app/TenantAppDetailPage').then((m) => ({ default: m.TenantAppDetailPage })),
)
const SettingsLayout = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsLayout })),
)
const SettingsProfilePage = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsProfilePage })),
)
const SettingsTeamPage = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsTeamPage })),
)
const SettingsConfirmationPage = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsConfirmationPage })),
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
          <Lazy>
            <GoogleCallbackPage />
          </Lazy>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/no-workspace',
            element: (
              <Lazy>
                <NoWorkspacePage />
              </Lazy>
            ),
          },
          { path: '/use-admin-portal', element: <UseAdminPortalPage /> },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app',
            element: <AppShell />,
            children: [
              { index: true, element: <WelcomePage /> },
              {
                path: 'orders',
                element: (
                  <Lazy>
                    <OrdersPage />
                  </Lazy>
                ),
              },
              {
                path: 'orders/confirmation',
                element: (
                  <Lazy>
                    <ConfirmationPage />
                  </Lazy>
                ),
              },
              {
                path: 'orders/returns',
                element: (
                  <Lazy>
                    <ReturnsPage />
                  </Lazy>
                ),
              },
              {
                path: 'orders/manifests',
                element: (
                  <Lazy>
                    <ManifestsPage />
                  </Lazy>
                ),
              },
              {
                path: 'products',
                element: (
                  <Lazy>
                    <ProductsPage />
                  </Lazy>
                ),
              },
              {
                path: 'products/unmapped',
                element: (
                  <Lazy>
                    <UnmappedProductsPage />
                  </Lazy>
                ),
              },
              {
                path: 'products/:id',
                element: (
                  <Lazy>
                    <ProductDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'apps',
                element: (
                  <Lazy>
                    <TenantAppsPage />
                  </Lazy>
                ),
              },
              {
                path: 'apps/:provider',
                element: (
                  <Lazy>
                    <TenantAppDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'settings',
                element: (
                  <Lazy>
                    <SettingsLayout />
                  </Lazy>
                ),
                children: [
                  {
                    path: 'profil',
                    element: (
                      <Lazy>
                        <SettingsProfilePage />
                      </Lazy>
                    ),
                  },
                  {
                    path: 'equipe',
                    element: (
                      <Lazy>
                        <SettingsTeamPage />
                      </Lazy>
                    ),
                  },
                  {
                    path: 'confirmation',
                    element: (
                      <Lazy>
                        <SettingsConfirmationPage />
                      </Lazy>
                    ),
                  },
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
