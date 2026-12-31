import { lazy, Suspense, useLayoutEffect, type ReactNode } from 'react'
import { ConfirmProvider } from '@afterlead/ui'
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useParams,
  type RouteObject,
} from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { HR_MODULE_ENABLED } from '@/lib/hr-features'
import { AuthProvider } from '@/auth/auth-provider'
import { RequireAuth } from '@/auth/RequireAuth'
import {
  WorkspaceColdBootSkeleton,
  WorkspaceSwitchOverlayHost,
} from '@/components/layout/WorkspaceSwitchOverlay'
import { setAppNavigate } from '@/lib/app-navigate'
import { setNavTarget } from '@/lib/nav-pending'
import { prefetchRoute } from '@/lib/route-prefetch'
import { readWorkspaceSwitching, removeBootWorkspaceSwitchOverlay } from '@/lib/workspace-switch-state'
import {
  loadAnalyticsWorkspacePage,
  loadCatalogWorkspacePage,
  loadExpeditionPage,
  loadFinancePage,
  loadHrPage,
  loadHrEmployeesPage,
  loadHrLeavesPage,
  loadHrPayrollPage,
  loadHrSettingsPage,
  loadCalendarPage,
  loadHomePage,
  loadOrdersWorkspacePage,
  loadPurchasingWorkspacePage,
  loadReturnsPage,
  loadSettingsLayout,
  loadStockWorkspacePage,
  loadWmsPreparationPage,
  loadWmsReceptionPage,
} from '@/lib/route-chunks'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { AskAiProviders } from '@/components/ask-ai/ask-ai-providers'
import { BugReportProvider } from '@/components/bug-report/BugReportProvider'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { HrPageSkeleton } from '@/pages/hr/hr-ui'
import { WmsRouteGuard } from '@/components/layout/WmsRouteGuard'
import { PermissionGate } from '@/components/PermissionGate'
import { ConfirmationPage } from '@/pages/orders/ConfirmationPage'

const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
)
/** Inline compile-time check so Rollup drops konva / three.js chunks when the designer is off. */
const VISUAL_DESIGNER = import.meta.env.VITE_WMS_VISUAL_DESIGNER === 'true'
const OutlineHarnessPage = VISUAL_DESIGNER
  ? lazy(() =>
      import('@/pages/e2e/OutlineHarnessPage').then((m) => ({ default: m.OutlineHarnessPage })),
    )
  : null
const VerifyEmailPage = lazy(() =>
  import('@/pages/auth/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })),
)
const AcceptTeamInvitePage = lazy(() =>
  import('@/pages/invite/AcceptTeamInvitePage').then((m) => ({
    default: m.AcceptTeamInvitePage,
  })),
)
const UseAdminPortalPage = lazy(() =>
  import('@/pages/UseAdminPortalPage').then((m) => ({ default: m.UseAdminPortalPage })),
)
const HomePage = lazy(() =>
  loadHomePage().then((m) => ({ default: m.HomePage })),
)
const CalendarPage = lazy(() =>
  loadCalendarPage().then((m) => ({ default: m.CalendarPage })),
)
const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))
const OrdersWorkspacePage = lazy(() =>
  loadOrdersWorkspacePage().then((m) => ({ default: m.OrdersWorkspacePage })),
)
const MyUpsellPointsPage = lazy(() =>
  import('@/pages/orders/MyUpsellPointsPage').then((m) => ({
    default: m.MyUpsellPointsPage,
  })),
)
const UiGalleryPage = lazy(() =>
  import('@/pages/_ui/UiGalleryPage').then((m) => ({ default: m.UiGalleryPage })),
)
const ExpeditionPage = lazy(() =>
  loadExpeditionPage().then((m) => ({ default: m.ExpeditionPage })),
)
const ExpeditionLotParcelsPage = lazy(() =>
  import('@/pages/expedition/ExpeditionLotParcelsPage').then((m) => ({ default: m.ExpeditionLotParcelsPage })),
)
const ReturnsPage = lazy(() =>
  loadReturnsPage().then((m) => ({ default: m.ReturnsPage })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)
const CatalogWorkspacePage = lazy(() =>
  loadCatalogWorkspacePage().then((m) => ({ default: m.CatalogWorkspacePage })),
)
const StockWorkspacePage = lazy(() =>
  loadStockWorkspacePage().then((m) => ({ default: m.StockWorkspacePage })),
)
const PurchasingWorkspacePage = lazy(() =>
  loadPurchasingWorkspacePage().then((m) => ({
    default: m.PurchasingWorkspacePage,
  })),
)
const InternalReleasesPage = lazy(() =>
  import('@/pages/products/InternalReleasesPage').then((m) => ({ default: m.InternalReleasesPage })),
)
const SupplierAccountPage = lazy(() =>
  import('@/pages/products/SupplierAccountPage').then((m) => ({
    default: m.SupplierAccountPage,
  })),
)
const WmsPickPage = lazy(() =>
  import('@/pages/wms/WmsPickPage').then((m) => ({ default: m.WmsPickPage })),
)
const WmsWavePage = lazy(() =>
  import('@/pages/wms/WmsWavePage').then((m) => ({ default: m.WmsWavePage })),
)
const WmsPutawayPage = lazy(() =>
  import('@/pages/wms/WmsPutawayPage').then((m) => ({ default: m.WmsPutawayPage })),
)
const WmsPreparationPage = lazy(() =>
  loadWmsPreparationPage().then((m) => ({ default: m.WmsPreparationPage })),
)
const WmsReceptionPage = lazy(() =>
  loadWmsReceptionPage().then((m) => ({ default: m.WmsReceptionPage })),
)
const WmsDotationsPage = lazy(() =>
  import('@/pages/wms/handouts/WmsDotationsPage').then((m) => ({ default: m.WmsDotationsPage })),
)
const WmsReadyBagsPage = lazy(() =>
  import('@/pages/wms/WmsReadyBagsPage').then((m) => ({ default: m.WmsReadyBagsPage })),
)
const WmsLocationsPage = lazy(() =>
  import('@/pages/wms/WmsLocationsPage').then((m) => ({ default: m.WmsLocationsPage })),
)
const WmsWarehouseRedirect = lazy(() =>
  import('@/pages/wms/WmsWarehouseRedirect').then((m) => ({ default: m.WmsWarehouseRedirect })),
)
const WarehouseLayoutPage = VISUAL_DESIGNER
  ? lazy(() =>
      import('@/pages/wms/layout/WarehouseLayoutPage').then((m) => ({
        default: m.WarehouseLayoutPage,
      })),
    )
  : null
const WmsStructureLocationsPage = lazy(() =>
  import('@/pages/wms/structure/WmsStructureLocationsPage').then((m) => ({
    default: m.WmsStructureLocationsPage,
  })),
)
const WmsMovePage = lazy(() =>
  import('@/pages/wms/WmsMovePage').then((m) => ({ default: m.WmsMovePage })),
)
const TenantAppDetailPage = lazy(() =>
  import('@/pages/apps/AppsDetailPage').then((m) => ({ default: m.AppsDetailPage })),
)
const SettingsLayout = lazy(() =>
  loadSettingsLayout().then((m) => ({ default: m.SettingsLayout })),
)
const SettingsAccountWorkspace = lazy(() =>
  import('@/pages/settings/SettingsAccountWorkspace').then((m) => ({
    default: m.SettingsAccountWorkspace,
  })),
)
const SettingsCompanyWorkspace = lazy(() =>
  import('@/pages/settings/SettingsCompanyWorkspace').then((m) => ({
    default: m.SettingsCompanyWorkspace,
  })),
)
const SettingsBrandsWorkspace = lazy(() =>
  import('@/pages/settings/SettingsBrandsWorkspace').then((m) => ({
    default: m.SettingsBrandsWorkspace,
  })),
)
const SettingsTeamWorkspace = lazy(() =>
  import('@/pages/settings/SettingsTeamWorkspace').then((m) => ({
    default: m.SettingsTeamWorkspace,
  })),
)
const SettingsTeamEditorPage = lazy(() =>
  import('@/pages/settings/SettingsTeamEditorPage').then((m) => ({
    default: m.SettingsTeamEditorPage,
  })),
)
const PosLayout = lazy(() =>
  import('@/pages/pos/PosLayout').then((m) => ({ default: m.PosLayout })),
)
const AiFullscreenPage = lazy(() =>
  import('@/pages/ai/AiFullscreenPage').then((m) => ({
    default: m.AiFullscreenPage,
  })),
)
const PosSellPage = lazy(() =>
  import('@/pages/pos/PosSellPage').then((m) => ({ default: m.PosSellPage })),
)
const PosCheckoutPage = lazy(() =>
  import('@/pages/pos/PosCheckoutPage').then((m) => ({ default: m.PosCheckoutPage })),
)
const PosSalesPage = lazy(() =>
  import('@/pages/pos/PosSalesPage').then((m) => ({ default: m.PosSalesPage })),
)
const PosSaleDetailPage = lazy(() =>
  import('@/pages/pos/PosSalesPage').then((m) => ({ default: m.PosSaleDetailPage })),
)
const PosSettingsPage = lazy(() =>
  import('@/pages/pos/PosSettingsPage').then((m) => ({ default: m.PosSettingsPage })),
)
const PosProductsPage = lazy(() =>
  import('@/pages/pos/PosProductsPage').then((m) => ({ default: m.PosProductsPage })),
)
const AnalyticsWorkspacePage = lazy(() =>
  loadAnalyticsWorkspacePage().then((m) => ({
    default: m.AnalyticsWorkspacePage,
  })),
)
const FinancePage = lazy(() =>
  loadFinancePage().then((m) => ({ default: m.FinancePage })),
)
const HrPage = lazy(() => loadHrPage().then((m) => ({ default: m.HrPage })))
const HrEmployeesPage = lazy(() =>
  loadHrEmployeesPage().then((m) => ({ default: m.HrEmployeesPage })),
)
const HrLeavesPage = lazy(() => loadHrLeavesPage().then((m) => ({ default: m.HrLeavesPage })))
const HrPayrollPage = lazy(() => loadHrPayrollPage().then((m) => ({ default: m.HrPayrollPage })))
const HrSettingsPage = lazy(() =>
  loadHrSettingsPage().then((m) => ({ default: m.HrSettingsPage })),
)
const SettingsAiAccessPage = lazy(() =>
  import('@/pages/settings/SettingsAiAccessPage').then((m) => ({
    default: m.SettingsAiAccessPage,
  })),
)
const SettingsWorkflowPage = lazy(() =>
  import('@/pages/settings/WorkflowPage').then((m) => ({ default: m.WorkflowPage })),
)
const WorkflowGroupLayout = lazy(() =>
  import('@/pages/settings/WorkflowGroupLayout').then((m) => ({ default: m.WorkflowGroupLayout })),
)
const SettingsStockRulesPage = lazy(() =>
  import('@/pages/settings/SettingsStockRulesPage').then((m) => ({
    default: m.SettingsStockRulesPage,
  })),
)
const SettingsCarrierStagesPage = lazy(() =>
  import('@/pages/settings/SettingsCarrierStagesPage').then((m) => ({
    default: m.SettingsCarrierStagesPage,
  })),
)
const SettingsOrderCreationPage = lazy(() =>
  import('@/pages/settings/SettingsOrderCreationPage').then((m) => ({
    default: m.SettingsOrderCreationPage,
  })),
)
const ChannelsGroupLayout = lazy(() =>
  import('@/pages/settings/ChannelsGroupLayout').then((m) => ({ default: m.ChannelsGroupLayout })),
)
const SettingsChannelConnectionPage = lazy(() =>
  import('@/pages/settings/SettingsChannelConnectionPage').then((m) => ({
    default: m.SettingsChannelConnectionPage,
  })),
)
const SettingsIntegrationDetailPage = lazy(() =>
  import('@/pages/settings/SettingsIntegrationDetailPage').then((m) => ({
    default: m.SettingsIntegrationDetailPage,
  })),
)
const ConfirmationGroupLayout = lazy(() =>
  import('@/pages/settings/confirmation/ConfirmationGroupLayout').then((m) => ({
    default: m.ConfirmationGroupLayout,
  })),
)
const ConfirmationLegacyRedirect = lazy(() =>
  import('@/pages/settings/confirmation/ConfirmationLegacyRedirect').then((m) => ({
    default: m.ConfirmationLegacyRedirect,
  })),
)
const SettingsConfirmationHorairesPage = lazy(() =>
  import('@/pages/settings/confirmation/SettingsConfirmationHorairesPage').then((m) => ({
    default: m.SettingsConfirmationHorairesPage,
  })),
)
const SettingsConfirmationFilePage = lazy(() =>
  import('@/pages/settings/confirmation/SettingsConfirmationFilePage').then((m) => ({
    default: m.SettingsConfirmationFilePage,
  })),
)
const SettingsConfirmationResultatsPage = lazy(() =>
  import('@/pages/settings/confirmation/SettingsConfirmationResultatsPage').then((m) => ({
    default: m.SettingsConfirmationResultatsPage,
  })),
)
const SettingsConfirmationPriorisationPage = lazy(() =>
  import('@/pages/settings/confirmation/SettingsConfirmationPriorisationPage').then((m) => ({
    default: m.SettingsConfirmationPriorisationPage,
  })),
)
const SettingsConfirmationPointsPage = lazy(() =>
  import('@/pages/settings/confirmation/SettingsConfirmationPointsPage').then((m) => ({
    default: m.SettingsConfirmationPointsPage,
  })),
)
const InventoryGroupLayout = lazy(() =>
  import('@/pages/settings/inventory/InventoryGroupLayout').then((m) => ({
    default: m.InventoryGroupLayout,
  })),
)
const SettingsStockSourcePage = lazy(() =>
  import('@/pages/settings/inventory/SettingsStockSourcePage').then((m) => ({
    default: m.SettingsStockSourcePage,
  })),
)
const SettingsStockAlertsPage = lazy(() =>
  import('@/pages/settings/inventory/SettingsStockAlertsPage').then((m) => ({
    default: m.SettingsStockAlertsPage,
  })),
)
const SettingsWmsPage = lazy(() =>
  import('@/pages/settings/inventory/SettingsWmsPage').then((m) => ({
    default: m.SettingsWmsPage,
  })),
)
const SettingsLocationCodesPage = lazy(() =>
  import('@/pages/settings/inventory/SettingsLocationCodesPage').then((m) => ({
    default: m.SettingsLocationCodesPage,
  })),
)
const SettingsWarehousesPage = lazy(() =>
  import('@/pages/settings/inventory/SettingsWarehousesPage').then((m) => ({
    default: m.SettingsWarehousesPage,
  })),
)
const SettingsShippingPage = lazy(() =>
  import('@/pages/settings/SettingsShippingPage').then((m) => ({
    default: m.SettingsShippingPage,
  })),
)
const SettingsActivityPage = lazy(() =>
  import('@/pages/settings/SettingsActivityPage').then((m) => ({
    default: m.SettingsActivityPage,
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

/** Routes hors shell (auth, etc.) : panneau vide jusqu’au chunk, puis fondu du contenu. */
function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>
}

/**
 * Lazy route under a layout (AppShell, POS): no boundary of its own. Router navigations are
 * transitions, so the layout's single Suspense boundary keeps the previous page on screen until
 * this chunk is ready — no skeleton flash between pages.
 */
function LazyOutlet({ children }: { children: ReactNode }) {
  return children
}

function WorkspaceRemountBoundary({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // Soft workspace switch: remount Ask AI + AppShell + SSE so nothing from the
  // previous tenant survives in React memory (tokens already swapped).
  return (
    <div key={user?.tenantId ?? 'boot'} className="contents">
      {children}
    </div>
  )
}

function AuthProviderLayout() {
  return (
    <AuthProvider>
      {/* Full-app skeleton while switch is in flight (old UI stays under until success). */}
      <WorkspaceSwitchOverlayHost />
      {/* Above AppShell so HMR/remount of the shell never drops the bug-report bus. */}
      <BugReportProvider>
        <WorkspaceRemountBoundary>
          <Outlet />
        </WorkspaceRemountBoundary>
      </BugReportProvider>
    </AuthProvider>
  )
}

function HomeRedirect() {
  const { user, status, bootstrapping } = useAuth()
  if (status === 'loading' || (bootstrapping && !user)) return <WorkspaceColdBootSkeleton />
  if (isPlatformUser(user)) return <Navigate to="/use-admin-portal" replace />
  return <Navigate to={homePathForUser(user)} replace />
}

/** Galerie du design system : dev ou propriétaire uniquement. */
function UiGalleryGate() {
  const { user } = useAuth()
  const allowed = import.meta.env.DEV || user?.membershipRole === 'OWNER'
  if (!allowed) return <Navigate to="/app/orders" replace />
  return <UiGalleryPage />
}

/** Old path → new path with a default `?tab=` (keeps other query keys). */
function RedirectToTab({ to, tab }: { to: string; tab: string }) {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (!params.get('tab')) params.set('tab', tab)
  const q = params.toString()
  return <Navigate to={`${to}${q ? `?${q}` : ''}${hash}`} replace />
}

/** Old « Manifestes » page (and its QR / activity deep links): the merged Expédition page, same `?manifest=`. */
function ManifestsRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={`/app/orders/expedition${search}${hash}`} replace />
}

/** PARCEL_ONLY: pick / pack / waves go to À étiqueter; classic keeps its Préparation tab. */
function ParcelAwarePrepRedirect({ classicTab, parcelTo }: { classicTab: string; parcelTab?: string; parcelTo?: string }) {
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const invQ = useInventorySettingsQuery(token, queryScope)
  const parcelOnly = invQ.data?.reservationMode === 'PARCEL_ONLY'
  if (parcelOnly) return <Navigate to={parcelTo ?? '/app/wms/preparation'} replace />
  return <RedirectToTab to="/app/wms/preparation" tab={classicTab} />
}

function DotationsPageRoute() {
  return (
    <PermissionGate anyOf={['warehouse.ready.plan']}>
      <LazyOutlet>
        <WmsDotationsPage />
      </LazyOutlet>
    </PermissionGate>
  )
}

function ParcelWaveGuard({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const invQ = useInventorySettingsQuery(token, queryScope)
  if (invQ.isPending && !invQ.data) return null
  if (invQ.data?.reservationMode === 'PARCEL_ONLY') return <Navigate to="/app/wms/preparation" replace />
  return <>{children}</>
}

function AnalyticsReportPathRedirect() {
  const { reportPath = 'commandes' } = useParams()
  return <RedirectToTab to="/app/analytics" tab={reportPath} />
}

function FinanceSectionRedirect() {
  const { section = 'vue-ensemble' } = useParams()
  return <RedirectToTab to="/app/finance" tab={section} />
}

/** HR module: feature-flag + hr.view / hr.payroll. */
function HrRouteGate({ children }: { children: ReactNode }) {
  if (!HR_MODULE_ENABLED) return <Navigate to="/app" replace />
  return <PermissionGate anyOf={['hr.view', 'hr.payroll']}>{children}</PermissionGate>
}

function HrLayout() {
  return (
    <HrRouteGate>
      <LayoutContentOutlet fallback={<HrPageSkeleton />} className="flex h-full min-h-0 flex-1 flex-col" />
    </HrRouteGate>
  )
}

/** Ancienne URL /app/apps/:provider → Réglages → Livraison / {provider}. */
function AppsProviderRedirect() {
  const { provider = '' } = useParams()
  return <Navigate to={`/app/settings/livraison/${provider}`} replace />
}

/** The whole route tree (exported so the settings smoke test can mount the real settings routes). */
export const appRoutes: RouteObject[] = [
  {
    element: <AuthProviderLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      ...(import.meta.env.DEV && OutlineHarnessPage
        ? [
            {
              path: '/e2e/outline',
              element: (
                <Suspense fallback={null}>
                  <OutlineHarnessPage />
                </Suspense>
              ),
            },
          ]
        : []),
      {
        path: '/login',
        element: (
          <Suspense fallback={null}>
            <LoginPage />
          </Suspense>
        ),
      },
      {
        path: '/verifier-email',
        element: (
          <Suspense fallback={null}>
            <VerifyEmailPage />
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
        path: '/signup/complete',
        element: <Navigate to="/login" replace />,
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AskAiProviders />,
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
              <Suspense fallback={null}>
                <UseAdminPortalPage />
              </Suspense>
            ),
          },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app/ai',
            element: (
              <Suspense fallback={null}>
                <AiFullscreenPage />
              </Suspense>
            ),
          },
          {
            path: '/app/ai/:conversationId',
            element: (
              <Suspense fallback={null}>
                <AiFullscreenPage />
              </Suspense>
            ),
          },
          {
            path: '/app/pos',
            element: (
              <PermissionGate anyOf={['pos.sell', 'pos.settings']}>
                <Suspense fallback={null}>
                  <PosLayout />
                </Suspense>
              </PermissionGate>
            ),
            children: [
              {
                index: true,
                element: (
                  <LazyOutlet>
                    <PosSellPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'encaisser',
                element: (
                  <LazyOutlet>
                    <PosCheckoutPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'ventes',
                element: (
                  <LazyOutlet>
                    <PosSalesPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'ventes/:id',
                element: (
                  <LazyOutlet>
                    <PosSaleDetailPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'produits',
                element: (
                  <LazyOutlet>
                    <PosProductsPage />
                  </LazyOutlet>
                ),
              },
              {
                path: 'reglages',
                element: (
                  <PermissionGate anyOf={['pos.settings']}>
                    <LazyOutlet>
                      <PosSettingsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
            ],
          },
          {
            path: '/app',
            element: <AppShell />,
            children: [
              {
                index: true,
                element: (
                  <PermissionGate anyOf={['home.view']}>
                    <LazyOutlet>
                      <HomePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'calendar',
                element: (
                  <PermissionGate anyOf={['calendar.view']}>
                    <LazyOutlet>
                      <CalendarPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: '_ui',
                element: (
                  <LazyOutlet>
                    <UiGalleryGate />
                  </LazyOutlet>
                ),
              },
              {
                path: 'orders',
                element: (
                  <PermissionGate anyOf={['orders.view', 'confirmation.supervise']}>
                    <LazyOutlet>
                      <OrdersWorkspacePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/confirmation',
                // Eager : page agent principale — évite Suspense + chunk au reload.
                element: (
                  <PermissionGate anyOf={['confirmation.view', 'confirmation.view_assigned']}>
                    <ConfirmationPage />
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/mes-points',
                element: (
                  <PermissionGate anyOf={['confirmation.points']}>
                    <LazyOutlet>
                      <MyUpsellPointsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/supervision',
                element: <RedirectToTab to="/app/orders" tab="supervision" />,
              },
              {
                path: 'orders/returns',
                element: (
                  <PermissionGate anyOf={['returns.view']}>
                    <LazyOutlet>
                      <ReturnsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                // « Expédition »: the day on one screen — counters, scan station, today's manifests.
                path: 'orders/expedition',
                element: (
                  <PermissionGate anyOf={['shipping.view', 'shipping.scan', 'orders.edit']}>
                    <LazyOutlet>
                      <ExpeditionPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/expedition/lots/:lotId',
                element: (
                  <PermissionGate anyOf={['shipping.view', 'shipping.scan', 'orders.edit']}>
                    <LazyOutlet>
                      <ExpeditionLotParcelsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/expedition/parcels',
                element: (
                  <PermissionGate anyOf={['shipping.view', 'shipping.scan', 'orders.edit']}>
                    <LazyOutlet>
                      <ExpeditionLotParcelsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              // Old links (Expédier, Manifestes, Vérification, QR / activity deep links) land on the merged page.
              { path: 'orders/expedier', element: <Navigate to="/app/orders/expedition" replace /> },
              { path: 'orders/verification', element: <Navigate to="/app/orders/expedition" replace /> },
              { path: 'orders/manifests', element: <ManifestsRedirect /> },
              {
                // Lots are the groups of « Prêt à expédier » now (old links and QR codes land there).
                path: 'orders/lots',
                element: <Navigate to="/app/orders?stage=ready" replace />,
              },
              {
                path: 'products/inventory',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'warehouse.counts.view', 'inventory.adjust']}>
                    <LazyOutlet>
                      <StockWorkspacePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/sorties-internes',
                element: (
                  <PermissionGate anyOf={['internal_release.create', 'internal_release.approve', 'internal_release.handover', 'inventory.view']}>
                    <LazyOutlet>
                      <InternalReleasesPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/achats',
                element: (
                  <PermissionGate anyOf={['procurement.view']}>
                    <LazyOutlet>
                      <PurchasingWorkspacePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/achats/fournisseurs/:id',
                element: (
                  <PermissionGate anyOf={['procurement.view']}>
                    <LazyOutlet>
                      <SupplierAccountPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/approvisionnement/fournisseurs',
                element: <RedirectToTab to="/app/products/achats" tab="fournisseurs" />,
              },
              {
                path: 'products/approvisionnement/bons-de-commande',
                element: <RedirectToTab to="/app/products/achats" tab="bons" />,
              },
              {
                path: 'products/approvisionnement/receptions',
                element: <RedirectToTab to="/app/wms/reception" tab="receptionner" />,
              },
              {
                path: 'products/movements',
                element: <RedirectToTab to="/app/products/inventory" tab="mouvements" />,
              },
              {
                path: 'products/stock-sync',
                element: <RedirectToTab to="/app/settings/marques" tab="sync-stock" />,
              },
              {
                path: 'products/categories',
                element: <RedirectToTab to="/app/products" tab="categories" />,
              },
              {
                path: 'products/locations',
                element: <Navigate to="/app/settings/inventaire/entrepots" replace />,
              },
              {
                element: <WmsRouteGuard />,
                children: [
                  {
                    path: 'wms',
                    element: <Navigate to="/app/wms/preparation" replace />,
                  },
                  {
                    path: 'wms/structure',
                    element: <Navigate to="/app/settings/inventaire/entrepot" replace />,
                  },
                  {
                    path: 'wms/map',
                    element: VISUAL_DESIGNER ? (
                      <PermissionGate anyOf={['inventory.view', 'warehouse.prep.view', 'warehouse.locations.layout']}>
                        <LazyOutlet>
                          <WmsWarehouseRedirect mode="live" />
                        </LazyOutlet>
                      </PermissionGate>
                    ) : (
                      <Navigate to="/app/wms/structure" replace />
                    ),
                  },
                  {
                    path: 'wms/layout',
                    element: VISUAL_DESIGNER ? (
                      <PermissionGate anyOf={['warehouse.locations.layout', 'inventory.adjust']}>
                        <LazyOutlet>
                          <WmsWarehouseRedirect mode="design" />
                        </LazyOutlet>
                      </PermissionGate>
                    ) : (
                      <Navigate to="/app/wms/structure" replace />
                    ),
                  },
                  {
                    path: 'wms/preparation',
                    element: (
                      <PermissionGate
                        anyOf={['inventory.view', 'inventory.adjust', 'warehouse.prep.pick', 'warehouse.prep.pack', 'warehouse.ready.plan']}
                      >
                        <LazyOutlet>
                          <WmsPreparationPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'wms/reception',
                    element: (
                      <PermissionGate anyOf={['inventory.view', 'inventory.adjust', 'warehouse.putaway.view', 'procurement.view']}>
                        <LazyOutlet>
                          <WmsReceptionPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'wms/pick',
                    element: <ParcelAwarePrepRedirect classicTab="vagues" parcelTab="emballage" />,
                  },
                  {
                    path: 'wms/pick/wave/:waveId/sort',
                    element: (
                      <ParcelWaveGuard>
                        <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                          <LazyOutlet>
                            <WmsWavePage mode="sort" />
                          </LazyOutlet>
                        </PermissionGate>
                      </ParcelWaveGuard>
                    ),
                  },
                  {
                    path: 'wms/pick/wave/:waveId',
                    element: (
                      <ParcelWaveGuard>
                        <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                          <LazyOutlet>
                            <WmsWavePage />
                          </LazyOutlet>
                        </PermissionGate>
                      </ParcelWaveGuard>
                    ),
                  },
                  {
                    path: 'wms/pick/:taskId',
                    element: (
                      <ParcelWaveGuard>
                        <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                          <LazyOutlet>
                            <WmsPickPage />
                          </LazyOutlet>
                        </PermissionGate>
                      </ParcelWaveGuard>
                    ),
                  },
                  {
                    path: 'wms/colis-prets',
                    element: (
                      <PermissionGate anyOf={['warehouse.ready.plan', 'warehouse.prep.pack', 'inventory.view', 'inventory.adjust']}>
                        <LazyOutlet>
                          <WmsReadyBagsPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'wms/pack',
                    // Classic: order pack station (Emballage). PARCEL_ONLY: never pack orders → Emballage (bags).
                    element: <ParcelAwarePrepRedirect classicTab="emballage" parcelTab="emballage" />,
                  },
                  {
                    path: 'wms/putaway',
                    element: <RedirectToTab to="/app/wms/reception" tab="ranger" />,
                  },
                  {
                    path: 'wms/dotations',
                    element: <DotationsPageRoute />,
                  },
                  {
                    path: 'wms/dotations/:id',
                    element: <DotationsPageRoute />,
                  },
                  // Équipe entrepôt (performance) moved to Analytique.
                  {
                    path: 'wms/team',
                    element: <RedirectToTab to="/app/analytics" tab="entrepot" />,
                  },
                  {
                    path: 'wms/locations',
                    element: (
                      <PermissionGate anyOf={['inventory.view', 'warehouse.prep.view']}>
                        {VISUAL_DESIGNER ? (
                          <LazyOutlet>
                            <WmsLocationsPage />
                          </LazyOutlet>
                        ) : (
                          <LazyOutlet>
                            <WmsStructureLocationsPage />
                          </LazyOutlet>
                        )}
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'wms/warehouses/:warehouseId/layout',
                    element: WarehouseLayoutPage ? (
                      <PermissionGate anyOf={['inventory.view', 'warehouse.prep.view', 'warehouse.locations.layout']}>
                        <LazyOutlet>
                          <WarehouseLayoutPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ) : (
                      <Navigate to="/app/wms/structure" replace />
                    ),
                  },
                  {
                    path: 'wms/labels',
                    element: <ParcelAwarePrepRedirect classicTab="vagues" parcelTo="/app/orders/expedition" />,
                  },
                  {
                    // Entrepôt › Inventaire merged into Produits › Stock › Comptage.
                    path: 'wms/counts',
                    element: <RedirectToTab to="/app/products/inventory" tab="comptage" />,
                  },
                  {
                    path: 'wms/move',
                    element: (
                      <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                        <LazyOutlet>
                          <WmsMovePage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'wms/putaway/:taskId',
                    element: (
                      <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                        <LazyOutlet>
                          <WmsPutawayPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                ],
              },
              {
                path: 'products/catalog-sync',
                element: <RedirectToTab to="/app/products" tab="a-lier" />,
              },
              {
                path: 'products/unmapped',
                element: <RedirectToTab to="/app/products" tab="a-lier" />,
              },
              {
                path: 'products',
                element: (
                  <PermissionGate anyOf={['products.view']}>
                    <LazyOutlet>
                      <CatalogWorkspacePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
                children: [{ path: ':id' }],
              },
              {
                path: 'analytics',
                element: (
                  <PermissionGate anyOf={['analytics.overview', 'finance.overview', 'analytics.warehouse', 'warehouse.all_warehouses']}>
                    <LazyOutlet>
                      <AnalyticsWorkspacePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'analytics/entrepot',
                element: <RedirectToTab to="/app/analytics" tab="entrepot" />,
              },
              {
                path: 'analytics/finance',
                element: <RedirectToTab to="/app/finance" tab="rapports" />,
              },
              {
                path: 'finance/rapports',
                element: <RedirectToTab to="/app/finance" tab="rapports" />,
              },
              {
                path: 'analytics/:reportPath',
                element: <AnalyticsReportPathRedirect />,
              },
              {
                path: 'finance',
                element: (
                  <PermissionGate anyOf={['finance.overview']}>
                    <LazyOutlet>
                      <FinancePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'finance/:section',
                element: <FinanceSectionRedirect />,
              },
              {
                path: 'hr',
                element: <HrLayout />,
                children: [
                  {
                    index: true,
                    element: (
                      <LazyOutlet>
                        <HrPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'employees',
                    element: (
                      <LazyOutlet>
                        <HrEmployeesPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'leaves',
                    element: (
                      <LazyOutlet>
                        <HrLeavesPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'presence',
                    element: <Navigate to="/app/hr/employees" replace />,
                  },
                  {
                    path: 'payroll',
                    element: (
                      <LazyOutlet>
                        <HrPayrollPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'payroll/:runId',
                    element: (
                      <LazyOutlet>
                        <HrPayrollPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'parametres',
                    element: (
                      <LazyOutlet>
                        <HrSettingsPage />
                      </LazyOutlet>
                    ),
                  },
                ],
              },
              // Anciennes URL Applications : les boutiques vivent dans
              // Réglages → Canaux, les transporteurs dans Réglages → Livraison.
              {
                path: 'apps',
                element: <Navigate to="/app/settings/livraison?tab=transporteurs" replace />,
              },
              {
                path: 'apps/shopify',
                element: <Navigate to="/app/settings/marques" replace />,
              },
              {
                path: 'apps/woocommerce',
                element: <Navigate to="/app/settings/marques" replace />,
              },
              {
                path: 'apps/:provider',
                element: <AppsProviderRedirect />,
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
                    path: 'compte',
                    element: (
                      <LazyOutlet>
                        <SettingsAccountWorkspace />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'profil',
                    element: <RedirectToTab to="/app/settings/compte" tab="profil" />,
                  },
                  {
                    path: 'apparence',
                    element: <RedirectToTab to="/app/settings/compte" tab="apparence" />,
                  },
                  {
                    path: 'notifications',
                    element: <RedirectToTab to="/app/settings/compte" tab="notifications" />,
                  },
                  {
                    path: 'securite',
                    element: <RedirectToTab to="/app/settings/compte" tab="securite" />,
                  },
                  {
                    path: 'entreprise',
                    element: (
                      <LazyOutlet>
                        <SettingsCompanyWorkspace />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'modules',
                    element: <RedirectToTab to="/app/settings/entreprise" tab="modules" />,
                  },
                  {
                    path: 'marques',
                    element: (
                      <LazyOutlet>
                        <SettingsBrandsWorkspace />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'equipe',
                    element: (
                      <PermissionGate anyOf={['settings.users']}>
                        <LazyOutlet>
                          <SettingsTeamWorkspace />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'equipe/teams/:id',
                    element: (
                      <PermissionGate anyOf={['settings.users']}>
                        <LazyOutlet>
                          <SettingsTeamEditorPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'canaux',
                    element: (
                      <LazyOutlet>
                        <ChannelsGroupLayout />
                      </LazyOutlet>
                    ),
                    children: [
                      {
                        index: true,
                        element: <RedirectToTab to="/app/settings/marques" tab="marques" />,
                      },
                      {
                        path: 'canaux-vente',
                        element: <RedirectToTab to="/app/settings/marques" tab="canaux" />,
                      },
                      {
                        path: 'canaux-vente/:channelId',
                        element: (
                          <LazyOutlet>
                            <SettingsChannelConnectionPage />
                          </LazyOutlet>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'integrations',
                    element: <RedirectToTab to="/app/settings/marques" tab="canaux" />,
                  },
                  {
                    path: 'integrations/connexions',
                    element: <RedirectToTab to="/app/settings/marques" tab="canaux" />,
                  },
                  {
                    path: 'integrations/p/:provider',
                    element: (
                      <LazyOutlet>
                        <SettingsIntegrationDetailPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'users',
                    element: <RedirectToTab to="/app/settings/equipe" tab="users" />,
                  },
                  {
                    path: 'teams',
                    element: <RedirectToTab to="/app/settings/equipe" tab="teams" />,
                  },
                  {
                    path: 'presence',
                    element: <RedirectToTab to="/app/settings/equipe" tab="presence" />,
                  },
                  {
                    path: 'assistant-ia',
                    element: (
                      <PermissionGate anyOf={['settings.users']}>
                        <LazyOutlet>
                          <SettingsAiAccessPage />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                  },

                  {
                    path: 'workflow',
                    element: (
                      <PermissionGate anyOf={['settings.workflow']}>
                        <LazyOutlet>
                          <WorkflowGroupLayout />
                        </LazyOutlet>
                      </PermissionGate>
                    ),
                    children: [
                      {
                        index: true,
                        element: (
                          <LazyOutlet>
                            <SettingsWorkflowPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'regles-stock',
                        element: <Navigate to="/app/settings/inventaire/regles-stock" replace />,
                      },
                      {
                        path: 'transporteurs',
                        element: (
                          <LazyOutlet>
                            <SettingsCarrierStagesPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'creation',
                        element: (
                          <LazyOutlet>
                            <SettingsOrderCreationPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        // Automatic release is disabled (manual only): the old settings page is hidden.
                        path: 'transmission',
                        element: <Navigate to="/app/settings/workflow" replace />,
                      },
                    ],
                  },
                  {
                    path: 'confirmation',
                    element: (
                      <LazyOutlet>
                        <ConfirmationGroupLayout />
                      </LazyOutlet>
                    ),
                    children: [
                      {
                        index: true,
                        element: (
                          <LazyOutlet>
                            <ConfirmationLegacyRedirect />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'horaires',
                        element: (
                          <LazyOutlet>
                            <SettingsConfirmationHorairesPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'file',
                        element: (
                          <LazyOutlet>
                            <SettingsConfirmationFilePage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'resultats',
                        element: (
                          <LazyOutlet>
                            <SettingsConfirmationResultatsPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'priorisation',
                        element: (
                          <LazyOutlet>
                            <SettingsConfirmationPriorisationPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'points',
                        element: (
                          <LazyOutlet>
                            <SettingsConfirmationPointsPage />
                          </LazyOutlet>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'inventaire',
                    element: (
                      <LazyOutlet>
                        <InventoryGroupLayout />
                      </LazyOutlet>
                    ),
                    children: [
                      {
                        index: true,
                        element: <Navigate to="/app/settings/inventaire/source" replace />,
                      },
                      {
                        path: 'source',
                        element: (
                          <LazyOutlet>
                            <SettingsStockSourcePage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'regles-stock',
                        element: (
                          <PermissionGate anyOf={['settings.workflow']}>
                            <LazyOutlet>
                              <SettingsStockRulesPage />
                            </LazyOutlet>
                          </PermissionGate>
                        ),
                      },
                      {
                        path: 'alertes',
                        element: (
                          <LazyOutlet>
                            <SettingsStockAlertsPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'entrepot',
                        element: (
                          <LazyOutlet>
                            <SettingsWmsPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'codes-emplacements',
                        element: (
                          <LazyOutlet>
                            <SettingsLocationCodesPage />
                          </LazyOutlet>
                        ),
                      },
                      {
                        path: 'entrepots',
                        element: (
                          <LazyOutlet>
                            <SettingsWarehousesPage />
                          </LazyOutlet>
                        ),
                      },
                    ],
                  },




                  {
                    path: 'livraison',
                    element: (
                      <LazyOutlet>
                        <SettingsShippingPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'livraison/:provider',
                    element: (
                      <LazyOutlet>
                        <TenantAppDetailPage />
                      </LazyOutlet>
                    ),
                  },
                  {
                    path: 'activite',
                    element: (
                      <LazyOutlet>
                        <SettingsActivityPage />
                      </LazyOutlet>
                    ),
                  },
                ],
              },
              {
                path: '*',
                element: (
                  <LazyOutlet>
                    <NotFoundPage />
                  </LazyOutlet>
                ),
              },
            ],
          },
            ],
          },
        ],
      },
    ],
  },
]

const router = createBrowserRouter(appRoutes)
setAppNavigate((to) => void router.navigate(to))
setNavTarget(router.state.location)
router.subscribe((state) => setNavTarget(state.location))
// Cold boot: fetch the current page's chunk alongside the shell instead of after it.
prefetchRoute(router.state.location.pathname, null)

export default function App() {
  useLayoutEffect(() => {
    // index.html paints a static dark shell before the bundle; React's own boot shell has replaced
    // it by now (a live workspace switch removes it from its overlay host instead).
    if (!readWorkspaceSwitching()) removeBootWorkspaceSwitchOverlay()
  }, [])
  return (
    <ConfirmProvider>
      <RouterProvider router={router} />
    </ConfirmProvider>
  )
}
