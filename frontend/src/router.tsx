import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useParams,
} from 'react-router-dom'

import {
  mapLegacyWorkspaceHubPath,
  WORKSPACE_HUB_NAV_HREF,
  WORKSPACE_HUB_PATH_PREFIX,
  WORKSPACE_HUB_SLUG,
  WORKSPACE_HUB_TITLE,
} from '@/lib/workspace-hub-tabs'
import { AuthProvider } from '@/auth/auth-context'
import { RequireAuth } from '@/auth/RequireAuth'
import { AppLayout } from '@/components/layout/AppLayout'
import { CalendarPage } from '@/pages/CalendarPage'
import { DashboardPage } from '@/pages/DashboardPage'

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
import { LoginPage } from '@/pages/LoginPage'
import { InventoryPage } from '@/pages/InventoryPage'
import { PurchasesPage } from '@/pages/PurchasesPage'
import { CrmPage } from '@/pages/CrmPage'
import { SectionPlaceholderPage } from '@/pages/SectionPlaceholderPage'
import { ShopifyOrdersPage } from '@/pages/ShopifyOrdersPage'
import { AskAiPage } from '@/pages/AskAiPage'
import { FinancePage } from '@/pages/FinancePage'
import { ReturnsPage } from '@/pages/ReturnsPage'
import { WalletPage } from '@/pages/WalletPage'
import { HrPage } from '@/pages/HrPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { RecentWorkspacePage } from '@/pages/RecentWorkspacePage'
import { IntegrationsPage } from '@/pages/IntegrationsPage'
import { MetaIntegrationsPage } from '@/pages/integrations/MetaIntegrationsPage'
import { ShopifyIntegrationsPage } from '@/pages/integrations/ShopifyIntegrationsPage'
import { IntegrationsSubpageLayout } from '@/pages/integrations/IntegrationsSubpageLayout'
import { MetaAdsPage } from '@/pages/MetaAdsPage'
import { MetaCallbackPage } from '@/pages/MetaCallbackPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { DeliveryPage } from '@/pages/DeliveryPage'
import { PackPickPage } from '@/pages/PackPickPage'
import { ProductsPage } from '@/pages/ProductsPage'
import { IdeaDumpFolderRouteFallback } from '@/pages/idea-dump/IdeaDumpFolderRouteFallback'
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
const h = (title: string) => ({ title })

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

function CodRouteFallback() {
  return (
    <div className="mx-auto flex min-h-[min(42vh,360px)] w-full max-w-[var(--erp-content-max-width,1642px)] items-center justify-center px-4 py-12 text-sm text-muted-foreground">
      Chargement…
    </div>
  )
}

function WorkspaceHubRouteFallback() {
  return (
    <div
      className="mx-auto w-full min-w-0 max-w-[var(--erp-content-max-width,1642px)] space-y-6 pb-10"
      aria-busy="true"
      aria-label="Chargement"
    >
      <div className="h-[42px] w-full animate-pulse rounded-xl bg-[#ECEEF2] dark:bg-muted" />
      <div className="h-[104px] w-full max-w-md animate-pulse rounded-xl bg-[#ECEEF2] dark:bg-muted" />
    </div>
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
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/',
            element: <AppLayout />,
            children: [
              { index: true, element: <Navigate to="/dashboard" replace /> },
              {
                path: 'dashboard',
                element: <DashboardPage />,
                handle: h('Dashboard'),
              },
              {
                path: 'ask-ai',
                element: <AskAiPage />,
                handle: h('After Lead AI'),
              },
              {
                path: 'calendar',
                element: <CalendarPage />,
                handle: h('Calendrier'),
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
            element: (
              <Suspense fallback={<CodRouteFallback />}>
                <CodConfirmationsPage />
              </Suspense>
            ),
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
            path: 'suppliers',
            element: <SectionPlaceholderPage />,
            handle: h('Suppliers'),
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
            path: 'settings',
            element: <SettingsPage />,
            handle: h('Settings'),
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
            path: 'integrations',
            element: <IntegrationsPage />,
            handle: h('Apps'),
          },
          {
            path: 'settings/meta/callback',
            element: <MetaCallbackPage />,
            handle: h('Meta OAuth'),
          },
          {
            path: 'meta-ads',
            element: <MetaAdsPage />,
            handle: h('Meta Ads'),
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
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
