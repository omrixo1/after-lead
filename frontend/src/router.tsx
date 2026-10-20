import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { OutletSkeleton, ShellSkeleton } from '@/components/platform/platform-skeletons'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { ConfirmationPage } from '@/pages/orders/ConfirmationPage'

const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const AcceptTeamInvitePage = lazy(() =>
  import('@/pages/invite/AcceptTeamInvitePage').then((m) => ({
    default: m.AcceptTeamInvitePage,
  })),
)
const UseAdminPortalPage = lazy(() =>
  import('@/pages/UseAdminPortalPage').then((m) => ({ default: m.UseAdminPortalPage })),
)
const WelcomePage = lazy(() =>
  import('@/pages/WelcomePage').then((m) => ({ default: m.WelcomePage })),
)
const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))
const OrdersPage = lazy(() =>
  import('@/pages/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
)
const ConfirmationSupervisorPage = lazy(() =>
  import('@/pages/orders/ConfirmationSupervisorPage').then((m) => ({
    default: m.ConfirmationSupervisorPage,
  })),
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
const InventoryPage = lazy(() =>
  import('@/pages/products/InventoryPage').then((m) => ({ default: m.InventoryPage })),
)
const MovementsPage = lazy(() =>
  import('@/pages/products/MovementsPage').then((m) => ({ default: m.MovementsPage })),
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
  import('@/pages/settings/SettingsProfilePage').then((m) => ({ default: m.SettingsProfilePage })),
)
const SettingsCompanyPage = lazy(() =>
  import('@/pages/settings/SettingsCompanyPage').then((m) => ({
    default: m.SettingsCompanyPage,
  })),
)
const SettingsUsersPage = lazy(() =>
  import('@/pages/settings/SettingsUsersPage').then((m) => ({ default: m.SettingsUsersPage })),
)
const SettingsTeamsPage = lazy(() =>
  import('@/pages/settings/SettingsTeamsPage').then((m) => ({ default: m.SettingsTeamsPage })),
)
const SettingsPresencePage = lazy(() =>
  import('@/pages/settings/SettingsPresencePage').then((m) => ({ default: m.SettingsPresencePage })),
)
const SettingsWorkflowPage = lazy(() =>
  import('@/pages/settings/WorkflowPage').then((m) => ({ default: m.WorkflowPage })),
)
const SettingsConfirmationPage = lazy(() =>
  import('@/pages/settings/SettingsConfirmationPage').then((m) => ({
    default: m.SettingsConfirmationPage,
  })),
)
const SettingsInventoryPage = lazy(() =>
  import('@/pages/settings/SettingsInventoryPage').then((m) => ({
    default: m.SettingsInventoryPage,
  })),
)
const SettingsShippingPage = lazy(() =>
  import('@/pages/settings/SettingsShippingPage').then((m) => ({
    default: m.SettingsShippingPage,
  })),
)
const ScanRedirectPage = lazy(() =>
  import('@/pages/scan/ScanRedirectPage').then((m) => ({ default: m.ScanRedirectPage })),
)
const CourierManifestPage = lazy(() =>
  import('@/pages/courier/CourierManifestPage').then((m) => ({
    default: m.CourierManifestPage,
  })),
)
const CourierOrderPage = lazy(() =>
  import('@/pages/courier/CourierManifestPage').then((m) => ({
    default: m.CourierOrderPage,
  })),
)

/** Routes hors shell (auth, etc.) — shell complet en fallback. */
function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ShellSkeleton />}>{children}</Suspense>
}

/** Routes sous AppShell — ne pas remonter un 2ᵉ ShellSkeleton (lag + flash). */
function LazyOutlet({ children }: { children: ReactNode }) {
  return <Suspense fallback={<OutletSkeleton />}>{children}</Suspense>
}

function LazySettings({ children }: { children: ReactNode }) {
  return <Suspense fallback={<SettingsPageSkeleton />}>{children}</Suspense>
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
      {
        path: '/login',
        element: (
          <Suspense fallback={null}>
            <LoginPage />
          </Suspense>
        ),
      },
      {
        path: '/s/:token',
        element: (
          <Suspense fallback={null}>
            <ScanRedirectPage />
          </Suspense>
        ),
      },
      {
        path: '/courier/m/:token',
        element: (
          <Suspense fallback={null}>
            <CourierManifestPage />
          </Suspense>
        ),
      },
      {
        path: '/courier/m/:token/o/:orderId',
        element: (
          <Suspense fallback={null}>
            <CourierOrderPage />
          </Suspense>
        ),
      },
      {
        path: '/invite/team',
        element: (
          <Suspense fallback={null}>
            <AcceptTeamInvitePage />
          </Suspense>
        ),
      },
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
          {
            path: '/use-admin-portal',
            element: (
              <Suspense fallback={<ShellSkeleton />}>
                <UseAdminPortalPage />
              </Suspense>
            ),
          },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app',
            element: <AppShell />,
            children: [
              {
                index: true,
                element: (
                  <LazyOutlet>
                    <WelcomePage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'orders',
                element: (
                  <LazyOutlet>
                    <OrdersPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'orders/confirmation',
                // Eager : page agent principale — évite Suspense + chunk au reload.
                element: <ConfirmationPage />,
              },
              {
                path: 'orders/supervision',
                element: (
                  <LazyOutlet>
                    <ConfirmationSupervisorPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'orders/returns',
                element: (
                  <LazyOutlet>
                    <ReturnsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'orders/manifests',
                element: (
                  <LazyOutlet>
                    <ManifestsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'products/inventory',
                element: (
                  <LazyOutlet>
                    <InventoryPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'products/movements',
                element: (
                  <LazyOutlet>
                    <MovementsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'products/unmapped',
                element: (
                  <LazyOutlet>
                    <UnmappedProductsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'products',
                element: (
                  <LazyOutlet>
                    <ProductsPage />
                  </LazyOutlet>
                ),
                children: [{ path: ':id' }],
              },
              {
                path: 'apps',
                element: (
                  <LazyOutlet>
                    <TenantAppsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'apps/:provider',
                element: (
                  <LazyOutlet>
                    <TenantAppDetailPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'settings',
                element: (
                  <LazyOutlet>
                    <SettingsLayout />
                  </LazyOutlet>
                ),
                children: [
                  {
                    path: 'profil',
                    element: (
                      <LazySettings>
                        <SettingsProfilePage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'entreprise',
                    element: (
                      <LazySettings>
                        <SettingsCompanyPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'users',
                    element: (
                      <LazySettings>
                        <SettingsUsersPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'teams',
                    element: (
                      <LazySettings>
                        <SettingsTeamsPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'presence',
                    element: (
                      <LazySettings>
                        <SettingsPresencePage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'equipe',
                    element: <Navigate to="/app/settings/users" replace />,
                  },
                  {
                    path: 'workflow',
                    element: (
                      <LazySettings>
                        <SettingsWorkflowPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'confirmation',
                    element: (
                      <LazySettings>
                        <SettingsConfirmationPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'inventaire',
                    element: (
                      <LazySettings>
                        <SettingsInventoryPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'livraison',
                    element: (
                      <LazySettings>
                        <SettingsShippingPage />
                      </LazySettings>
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
