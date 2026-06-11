import { Suspense } from 'react'
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useOutletContext,
  useParams,
} from 'react-router-dom'

import {
  mapLegacyWorkspaceHubPath,
  WORKSPACE_HUB_CALENDAR_HREF,
  WORKSPACE_HUB_NAV_HREF,
  WORKSPACE_HUB_PATH_PREFIX,
  WORKSPACE_HUB_SLUG,
  WORKSPACE_HUB_TITLE,
} from '@/lib/workspace-hub-tabs'
import { AuthProvider } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { lazyWithRetry as lazy } from '@/lib/lazy-with-retry'
import { LoginPage } from '@/pages/LoginPage'
import { IdeaDumpFolderRouteFallback } from '@/pages/idea-dump/IdeaDumpFolderRouteFallback'

const CalendarPage = lazy(() =>
  import('@/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
)
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const DashboardJustMetricPlaceholderPage = lazy(() =>
  import('@/pages/DashboardJustMetricPlaceholderPage').then((m) => ({
    default: m.DashboardJustMetricPlaceholderPage,
  })),
)
const DashboardConfirmationKpisPage = lazy(() =>
  import('@/pages/DashboardConfirmationKpisPage').then((m) => ({
    default: m.DashboardConfirmationKpisPage,
  })),
)
const WorkspaceHubLayout = lazy(() =>
  import('@/pages/workspace/WorkspaceHubLayout').then((m) => ({
    default: m.WorkspaceHubLayout,
  })),
)
const DrivePage = lazy(() =>
  import('@/pages/DrivePage').then((m) => ({ default: m.DrivePage })),
)
const DriveHomePage = lazy(() =>
  import('@/pages/drive/DriveHomePage').then((m) => ({ default: m.DriveHomePage })),
)
const DriveFolderPage = lazy(() =>
  import('@/pages/drive/DriveFolderPage').then((m) => ({ default: m.DriveFolderPage })),
)
const DriveTrashPage = lazy(() =>
  import('@/pages/drive/DriveTrashPage').then((m) => ({ default: m.DriveTrashPage })),
)
const InventoryPage = lazy(() =>
  import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage })),
)
const PurchasesPage = lazy(() =>
  import('@/pages/PurchasesPage').then((m) => ({ default: m.PurchasesPage })),
)
const CrmPage = lazy(() =>
  import('@/pages/CrmPage').then((m) => ({ default: m.CrmPage })),
)
const SectionPlaceholderPage = lazy(() =>
  import('@/pages/SectionPlaceholderPage').then((m) => ({ default: m.SectionPlaceholderPage })),
)
const ShopifyOrdersPage = lazy(() =>
  import('@/pages/ShopifyOrdersPage').then((m) => ({ default: m.ShopifyOrdersPage })),
)
const FinancePage = lazy(() =>
  import('@/pages/FinancePage').then((m) => ({ default: m.FinancePage })),
)
const ReturnsPage = lazy(() =>
  import('@/pages/ReturnsPage').then((m) => ({ default: m.ReturnsPage })),
)
const WalletPage = lazy(() =>
  import('@/pages/WalletPage').then((m) => ({ default: m.WalletPage })),
)
const HrPage = lazy(() =>
  import('@/pages/HrPage').then((m) => ({ default: m.HrPage })),
)
const HistoryPage = lazy(() =>
  import('@/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
)
const RecentWorkspacePage = lazy(() =>
  import('@/pages/RecentWorkspacePage').then((m) => ({ default: m.RecentWorkspacePage })),
)
const IntegrationsPage = lazy(() =>
  import('@/pages/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })),
)
const MetaIntegrationsPage = lazy(() =>
  import('@/pages/integrations/MetaIntegrationsPage').then((m) => ({
    default: m.MetaIntegrationsPage,
  })),
)
const ShipperIntegrationsPage = lazy(() =>
  import('@/pages/integrations/ShipperIntegrationsPage').then((m) => ({
    default: m.ShipperIntegrationsPage,
  })),
)
const ShopifyIntegrationsPage = lazy(() =>
  import('@/pages/integrations/ShopifyIntegrationsPage').then((m) => ({
    default: m.ShopifyIntegrationsPage,
  })),
)
const WooCommerceIntegrationsPage = lazy(() =>
  import('@/pages/integrations/WooCommerceIntegrationsPage').then((m) => ({
    default: m.WooCommerceIntegrationsPage,
  })),
)
const PrestaShopIntegrationsPage = lazy(() =>
  import('@/pages/integrations/PrestaShopIntegrationsPage').then((m) => ({
    default: m.PrestaShopIntegrationsPage,
  })),
)
const IntegrationsSubpageLayout = lazy(() =>
  import('@/pages/integrations/IntegrationsSubpageLayout').then((m) => ({
    default: m.IntegrationsSubpageLayout,
  })),
)
const MetaAdsPage = lazy(() =>
  import('@/pages/MetaAdsPage').then((m) => ({ default: m.MetaAdsPage })),
)
const CatalogPage = lazy(() =>
  import('@/pages/CatalogPage').then((m) => ({ default: m.CatalogPage })),
)
const WebsitesHubLayout = lazy(() =>
  import('@/pages/websites/WebsitesHubLayout').then((m) => ({
    default: m.WebsitesHubLayout,
  })),
)
const WebsitesListPage = lazy(() =>
  import('@/pages/WebsitesListPage').then((m) => ({ default: m.WebsitesListPage })),
)
const WebsitePagesPage = lazy(() =>
  import('@/pages/WebsitePagesPage').then((m) => ({ default: m.WebsitePagesPage })),
)
const MetaCallbackPage = lazy(() =>
  import('@/pages/MetaCallbackPage').then((m) => ({ default: m.MetaCallbackPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const DeliveryPage = lazy(() =>
  import('@/pages/DeliveryPage').then((m) => ({ default: m.DeliveryPage })),
)
const PackPickPage = lazy(() =>
  import('@/pages/PackPickPage').then((m) => ({ default: m.PackPickPage })),
)
const ProductsPage = lazy(() =>
  import('@/pages/ProductsPage').then((m) => ({ default: m.ProductsPage })),
)
const CodConfirmationsPage = lazy(() =>
  import('@/pages/CodConfirmationsPage').then((m) => ({ default: m.CodConfirmationsPage })),
)
const IdeaDumpPage = lazy(() =>
  import('@/pages/IdeaDumpPage').then((m) => ({ default: m.IdeaDumpPage })),
)
const IdeaDumpHomePage = lazy(() =>
  import('@/pages/idea-dump/IdeaDumpHomePage').then((m) => ({ default: m.IdeaDumpHomePage })),
)
const IdeaDumpFolderPage = lazy(() =>
  import('@/pages/idea-dump/IdeaDumpFolderPage').then((m) => ({ default: m.IdeaDumpFolderPage })),
)
const AppLayout = lazy(() =>
  import('@/components/layout/AppLayout').then((m) => ({ default: m.AppLayout })),
)
const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))

const h = (title: string) => ({ title })

function AppPageSkeleton() {
  return <PageLogoLoader />
}

function DriveLegacyFolderRedirect() {
  const { folderId } = useParams<{ folderId: string }>()
  return <Navigate to={`${WORKSPACE_HUB_NAV_HREF}/folder/${folderId ?? ''}`} replace />
}

/** Redirige /idea-dump/... vers /drive-et-notes/... */
function WorkspaceHubLegacyRedirect() {
  const { pathname, search, hash } = useLocation()
  const target = mapLegacyWorkspaceHubPath(pathname) ?? WORKSPACE_HUB_PATH_PREFIX
  return <Navigate to={`${target}${search}${hash}`} replace />
}

function WorkspaceHubRouteFallback() {
  return <PageLogoLoader className="pb-10" />
}

/** Suspense unique pour toutes les pages authentifiées (shell AppLayout). */
function AuthenticatedPageOutlet() {
  const appLayoutContext = useOutletContext<AppLayoutOutletContext>()
  return (
    <Suspense fallback={<AppPageSkeleton />}>
      <Outlet context={appLayoutContext} />
    </Suspense>
  )
}

/** Auth context must wrap route tree *inside* the data router so hooks see the same Provider instance. */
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
              <Suspense
                fallback={
                  <div className="flex min-h-svh items-center justify-center bg-[#080808] text-white/60">
                    Chargement…
                  </div>
                }
              >
                <NoWorkspacePage />
              </Suspense>
            ),
          },
          {
            path: '/',
            element: (
              <Suspense fallback={<PageLogoLoader />}>
                <AppLayout />
              </Suspense>
            ),
            children: [
              {
                element: <AuthenticatedPageOutlet />,
                children: [
                  { index: true, element: <Navigate to="/dashboard" replace /> },
                  {
                    path: 'dashboard',
                    children: [
                      {
                        index: true,
                        element: <DashboardPage />,
                        handle: h('KPIs Globaux'),
                      },
                      {
                        path: 'livraison',
                        element: <DashboardJustMetricPlaceholderPage title="KPIs Livraison" />,
                        handle: h('KPIs Livraison'),
                      },
                      {
                        path: 'confirmation',
                        element: <DashboardConfirmationKpisPage />,
                        handle: h('KPIs Confirmation'),
                      },
                      {
                        path: 'confirmation-interne',
                        element: (
                          <Navigate to="/dashboard/confirmation?vue=externe" replace />
                        ),
                      },
                    ],
                  },
                  {
                    path: 'ask-ai',
                    element: <Navigate to="/dashboard" replace />,
                  },
                  {
                    path: 'calendar',
                    element: <Navigate to={WORKSPACE_HUB_CALENDAR_HREF} replace />,
                  },
                  {
                    path: 'drive',
                    element: <Navigate to={WORKSPACE_HUB_NAV_HREF} replace />,
                  },
                  {
                    path: 'drive/folder/:folderId',
                    element: <DriveLegacyFolderRedirect />,
                  },
                  {
                    path: 'idea-dump',
                    element: <Navigate to={WORKSPACE_HUB_PATH_PREFIX} replace />,
                  },
                  {
                    path: 'idea-dump/*',
                    element: <WorkspaceHubLegacyRedirect />,
                  },
                  {
                    path: WORKSPACE_HUB_SLUG,
                    element: (
                      <Suspense fallback={<WorkspaceHubRouteFallback />}>
                        <WorkspaceHubLayout />
                      </Suspense>
                    ),
                    handle: h(WORKSPACE_HUB_TITLE),
                    children: [
                      {
                        element: (
                          <Suspense fallback={<WorkspaceHubRouteFallback />}>
                            <IdeaDumpPage />
                          </Suspense>
                        ),
                        children: [
                          {
                            index: true,
                            element: (
                              <Suspense fallback={<WorkspaceHubRouteFallback />}>
                                <IdeaDumpHomePage />
                              </Suspense>
                            ),
                          },
                          {
                            path: 'folder/:folderId',
                            element: (
                              <Suspense fallback={<IdeaDumpFolderRouteFallback />}>
                                <IdeaDumpFolderPage />
                              </Suspense>
                            ),
                          },
                        ],
                      },
                      {
                        path: 'drive',
                        element: (
                          <Suspense fallback={<WorkspaceHubRouteFallback />}>
                            <DrivePage />
                          </Suspense>
                        ),
                        children: [
                          {
                            index: true,
                            element: (
                              <Suspense fallback={<WorkspaceHubRouteFallback />}>
                                <DriveHomePage />
                              </Suspense>
                            ),
                          },
                          {
                            path: 'folder/:folderId',
                            element: (
                              <Suspense fallback={<WorkspaceHubRouteFallback />}>
                                <DriveFolderPage />
                              </Suspense>
                            ),
                          },
                          {
                            path: 'trash',
                            element: (
                              <Suspense fallback={<WorkspaceHubRouteFallback />}>
                                <DriveTrashPage />
                              </Suspense>
                            ),
                          },
                        ],
                      },
                      {
                        path: 'calendar',
                        element: (
                          <Suspense fallback={<WorkspaceHubRouteFallback />}>
                            <CalendarPage />
                          </Suspense>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'recent',
                    element: <RecentWorkspacePage />,
                    handle: h('Récent'),
                  },
                  {
                    path: 'inventory',
                    element: <InventoryPage />,
                    handle: h('Stock Levels'),
                  },
                  {
                    path: 'purchases',
                    element: <PurchasesPage />,
                    handle: h('Procurement'),
                  },
                  {
                    path: 'sales',
                    element: <ShopifyOrdersPage />,
                    handle: h('All Orders'),
                  },
                  {
                    path: 'cod-confirmations',
                    element: <CodConfirmationsPage />,
                    handle: h('Confirmation'),
                  },
                  {
                    path: 'pack-pick',
                    element: <PackPickPage />,
                    handle: h('Pack & Pick'),
                  },
                  {
                    path: 'delivery',
                    element: <DeliveryPage />,
                    handle: h('Delivery'),
                  },
                  {
                    path: 'clients',
                    element: <CrmPage />,
                    handle: h('CRM'),
                  },
                  {
                    path: 'finance',
                    element: <FinancePage />,
                    handle: h('Finance'),
                  },
                  {
                    path: 'payroll',
                    element: <Navigate to="/finance?tab=payroll" replace />,
                  },
                  {
                    path: 'hr',
                    element: <HrPage />,
                    handle: h('HR & Employees'),
                  },
                  {
                    path: 'returns',
                    element: <ReturnsPage />,
                    handle: h('Returns'),
                  },
                  {
                    path: 'warehouses',
                    element: <Navigate to="/inventory?tab=warehouses" replace />,
                  },
                  {
                    path: 'products',
                    element: <ProductsPage />,
                    handle: h('Products'),
                  },
                  {
                    path: 'analytics',
                    element: <Navigate to="/dashboard" replace />,
                  },
                  {
                    path: 'reports',
                    element: <Navigate to="/dashboard" replace />,
                  },
                  {
                    path: 'forecasting',
                    element: <SectionPlaceholderPage />,
                    handle: h('Forecasting'),
                  },
                  {
                    path: 'settings/meta/callback',
                    element: <MetaCallbackPage />,
                    handle: h('Meta OAuth'),
                  },
                  {
                    path: 'settings/:section',
                    element: <SettingsPage />,
                    handle: h('Settings'),
                  },
                  {
                    path: 'settings',
                    element: <Navigate to="/settings/profil" replace />,
                  },
                  {
                    path: 'integrations/shopify',
                    element: (
                      <IntegrationsSubpageLayout>
                        <ShopifyIntegrationsPage />
                      </IntegrationsSubpageLayout>
                    ),
                    handle: h('Shopify'),
                  },
                  {
                    path: 'integrations/meta',
                    element: (
                      <IntegrationsSubpageLayout>
                        <MetaIntegrationsPage />
                      </IntegrationsSubpageLayout>
                    ),
                    handle: h('Meta'),
                  },
                  {
                    path: 'integrations/shipper',
                    element: (
                      <IntegrationsSubpageLayout>
                        <ShipperIntegrationsPage />
                      </IntegrationsSubpageLayout>
                    ),
                    handle: h('Shipper'),
                  },
                  {
                    path: 'integrations/woocommerce',
                    element: (
                      <IntegrationsSubpageLayout>
                        <WooCommerceIntegrationsPage />
                      </IntegrationsSubpageLayout>
                    ),
                    handle: h('WooCommerce'),
                  },
                  {
                    path: 'integrations/prestashop',
                    element: (
                      <IntegrationsSubpageLayout>
                        <PrestaShopIntegrationsPage />
                      </IntegrationsSubpageLayout>
                    ),
                    handle: h('PrestaShop'),
                  },
                  {
                    path: 'integrations',
                    element: <IntegrationsPage />,
                    handle: h('Apps'),
                  },
                  {
                    path: 'meta-ads',
                    element: <MetaAdsPage />,
                    handle: h('Meta Ads'),
                  },
                  {
                    path: 'catalog',
                    element: <Navigate to="/websites/catalog" replace />,
                  },
                  {
                    path: 'websites',
                    element: <WebsitesHubLayout />,
                    handle: h('My Websites'),
                    children: [
                      {
                        index: true,
                        element: <WebsitesListPage />,
                        handle: h('Sites'),
                      },
                      {
                        path: 'catalog',
                        element: <CatalogPage />,
                        handle: h('Catalogue'),
                      },
                      {
                        path: ':websiteId/pages',
                        element: <WebsitePagesPage />,
                        handle: h('Pages'),
                      },
                    ],
                  },
                  {
                    path: 'wallet',
                    element: <WalletPage />,
                    handle: h('Wallet'),
                  },
                  {
                    path: 'history',
                    element: <HistoryPage />,
                    handle: h('History'),
                  },
                  {
                    path: 'help',
                    element: <SectionPlaceholderPage />,
                    handle: h('Help'),
                  },
                ],
              },
            ],
          },
          { path: '*', element: <Navigate to="/dashboard" replace /> },
        ],
      },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
