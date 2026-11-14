import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useParams } from 'react-router-dom'

import { homePathForUser, isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AuthProvider } from '@/auth/auth-provider'
import { RequireAuth } from '@/auth/RequireAuth'
import { AskAiProviders } from '@/components/ask-ai/ask-ai-providers'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { AppShell } from '@/components/layout/AppShell'
import { PermissionGate } from '@/components/PermissionGate'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import {
  AiChatSkeleton,
  AnalyticsHubSkeleton,
  AnalyticsPageSkeleton,
  CardsPageSkeleton,
  HomePageSkeleton,
  KpiBoardSkeleton,
  ManifestsPageSkeleton,
  OrdersPageSkeleton,
  PosSellSkeleton,
  ProcurementPageSkeleton,
  SettingsShellSkeleton,
  TablePageSkeleton,
  TwoPanelFormSkeleton,
  WarehouseLayoutSkeleton,
  WmsLocationsSkeleton,
  WmsPackStationSkeleton,
  WmsPickBoardSkeleton,
  WmsStationSkeleton,
  WmsStructureSkeleton,
  WmsTeamSkeleton,
  WmsHandoutsSkeleton,
  withPagePad,
} from '@/components/skeletons/page-skeletons'
import { FinanceSkeleton } from '@/pages/finance/finance-ui'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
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
  import('@/pages/home/HomePage').then((m) => ({ default: m.HomePage })),
)
const GoogleCallbackPage = lazy(() => import('@/pages/auth/GoogleCallbackPage'))
const SignupCompletePage = lazy(() => import('@/pages/auth/SignupCompletePage'))
const NoWorkspacePage = lazy(() => import('@/pages/auth/NoWorkspacePage'))
const OrdersPage = lazy(() =>
  import('@/pages/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
)
const ConfirmationSupervisorPage = lazy(() =>
  import('@/pages/orders/ConfirmationSupervisorPage').then((m) => ({
    default: m.ConfirmationSupervisorPage,
  })),
)
const MyUpsellPointsPage = lazy(() =>
  import('@/pages/orders/MyUpsellPointsPage').then((m) => ({
    default: m.MyUpsellPointsPage,
  })),
)
const UiGalleryPage = lazy(() =>
  import('@/pages/_ui/UiGalleryPage').then((m) => ({ default: m.UiGalleryPage })),
)
const ReturnsPage = lazy(() =>
  import('@/pages/orders/ReturnsPage').then((m) => ({ default: m.ReturnsPage })),
)
const ManifestsPage = lazy(() =>
  import('@/pages/orders/ManifestsPage').then((m) => ({ default: m.ManifestsPage })),
)
const LotsPage = lazy(() =>
  import('@/pages/orders/LotsPage').then((m) => ({ default: m.LotsPage })),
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
const StockSyncPage = lazy(() =>
  import('@/pages/products/StockSyncPage').then((m) => ({ default: m.StockSyncPage })),
)
const CategoriesPage = lazy(() =>
  import('@/pages/products/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
)
const WmsPickPage = lazy(() =>
  import('@/pages/wms/WmsPickPage').then((m) => ({ default: m.WmsPickPage })),
)
const WmsWavePage = lazy(() =>
  import('@/pages/wms/WmsWavePage').then((m) => ({ default: m.WmsWavePage })),
)
const WmsPackPage = lazy(() =>
  import('@/pages/wms/WmsPackPage').then((m) => ({ default: m.WmsPackPage })),
)
const WmsPutawayPage = lazy(() =>
  import('@/pages/wms/WmsPutawayPage').then((m) => ({ default: m.WmsPutawayPage })),
)
const WmsHandoutsPage = lazy(() =>
  import('@/pages/wms/handouts/WmsHandoutsPage').then((m) => ({ default: m.WmsHandoutsPage })),
)
const WmsTeamPage = lazy(() =>
  import('@/pages/wms/team/WmsTeamPage').then((m) => ({ default: m.WmsTeamPage })),
)
const WmsLocationsPage = lazy(() =>
  import('@/pages/wms/WmsLocationsPage').then((m) => ({ default: m.WmsLocationsPage })),
)
const LocationsRoute = lazy(() =>
  import('@/pages/products/LocationsRoute').then((m) => ({ default: m.LocationsRoute })),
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
const WmsStructurePage = lazy(() =>
  import('@/pages/wms/structure/WmsStructurePage').then((m) => ({ default: m.WmsStructurePage })),
)
const WmsStructureLocationsPage = lazy(() =>
  import('@/pages/wms/structure/WmsStructureLocationsPage').then((m) => ({
    default: m.WmsStructureLocationsPage,
  })),
)
const WmsLabelsPage = lazy(() =>
  import('@/pages/wms/WmsLabelsPage').then((m) => ({ default: m.WmsLabelsPage })),
)
const WmsMovePage = lazy(() =>
  import('@/pages/wms/WmsMovePage').then((m) => ({ default: m.WmsMovePage })),
)
const CatalogSyncPage = lazy(() =>
  import('@/pages/products/CatalogSyncPage').then((m) => ({ default: m.CatalogSyncPage })),
)
const TenantAppDetailPage = lazy(() =>
  import('@/pages/apps/AppsDetailPage').then((m) => ({ default: m.AppsDetailPage })),
)
const SettingsLayout = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsLayout })),
)
const SettingsProfilePage = lazy(() =>
  import('@/pages/settings/SettingsProfilePage').then((m) => ({ default: m.SettingsProfilePage })),
)
const SettingsAppearancePage = lazy(() =>
  import('@/pages/settings/SettingsAppearancePage').then((m) => ({
    default: m.SettingsAppearancePage,
  })),
)
const SettingsModulesPage = lazy(() =>
  import('@/pages/settings/SettingsModulesPage').then((m) => ({
    default: m.SettingsModulesPage,
  })),
)
const SettingsSecurityPage = lazy(() =>
  import('@/pages/settings/SettingsSecurityPage').then((m) => ({
    default: m.SettingsSecurityPage,
  })),
)
const SettingsNotificationsPage = lazy(() =>
  import('@/pages/settings/SettingsNotificationsPage').then((m) => ({
    default: m.SettingsNotificationsPage,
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
const AnalyticsReportPage = lazy(() =>
  import('@/pages/analytics/AnalyticsReportPage').then((m) => ({ default: m.AnalyticsReportPage })),
)
const AnalyticsHubPage = lazy(() =>
  import('@/pages/analytics/AnalyticsHubPage').then((m) => ({ default: m.AnalyticsHubPage })),
)
const FinancePage = lazy(() =>
  import('@/pages/finance/FinancePage').then((m) => ({ default: m.FinancePage })),
)
const SuppliersPage = lazy(() =>
  import('@/pages/products/ProcurementPages').then((m) => ({ default: m.SuppliersPage })),
)
const PurchaseOrdersPage = lazy(() =>
  import('@/pages/products/ProcurementPages').then((m) => ({ default: m.PurchaseOrdersPage })),
)
const ReceiptsPage = lazy(() =>
  import('@/pages/products/ProcurementPages').then((m) => ({ default: m.ReceiptsPage })),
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
const SettingsBoutiquesPage = lazy(() =>
  import('@/pages/settings/SettingsBoutiquesPage').then((m) => ({
    default: m.SettingsBoutiquesPage,
  })),
)
const SettingsSalesChannelsPage = lazy(() =>
  import('@/pages/settings/SettingsSalesChannelsPage').then((m) => ({
    default: m.SettingsSalesChannelsPage,
  })),
)
const SettingsChannelConnectionPage = lazy(() =>
  import('@/pages/settings/SettingsChannelConnectionPage').then((m) => ({
    default: m.SettingsChannelConnectionPage,
  })),
)
const SettingsIntegrationsCatalogPage = lazy(() =>
  import('@/pages/settings/SettingsIntegrationsCatalogPage').then((m) => ({
    default: m.SettingsIntegrationsCatalogPage,
  })),
)
const SettingsIntegrationsConnectionsPage = lazy(() =>
  import('@/pages/settings/SettingsIntegrationsConnectionsPage').then((m) => ({
    default: m.SettingsIntegrationsConnectionsPage,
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

/** Routes hors shell (auth, etc.) — shell complet en fallback. */
function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ShellSkeleton />}>{children}</Suspense>
}

/** Routes sous AppShell — ne pas remonter un 2ᵉ ShellSkeleton (lag + flash). */
function LazyOutlet({
  children,
  fallback,
}: {
  children: ReactNode
  fallback?: ReactNode
}) {
  return (
    <Suspense fallback={fallback ?? settingsShellFallback}>{children}</Suspense>
  )
}

const ordersFallback = withPagePad(<OrdersPageSkeleton />)
const mesPointsFallback = withPagePad(
  <KpiBoardSkeleton
    kpis={3}
    columns={5}
    maxWidthClass="mx-auto max-w-3xl"
    columnWidths={['1fr', '1fr', '80px', '100px', '120px']}
    cellKinds={['medium', 'medium', 'badge', 'money', 'medium']}
  />,
)
const supervisionFallback = withPagePad(
  <KpiBoardSkeleton
    kpis={8}
    columns={4}
    columnWidths={['1.2fr', '1fr', '100px', '100px']}
    cellKinds={['long', 'medium', 'badge', 'money']}
  />,
)
const returnsFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['1.2fr', '1fr', '1fr', '100px', '100px', '120px', '100px']}
    cellKinds={['long', 'medium', 'medium', 'badge', 'badge', 'money', 'medium']}
    doubleLineColumns={[0]}
  />,
)
const manifestsFallback = <div className="bg-surface-1 p-4"><ManifestsPageSkeleton /></div>
const lotsFallback = withPagePad(
  <KpiBoardSkeleton
    kpis={4}
    columns={9}
    columnWidths={['1fr', '1fr', '1fr', '80px', '80px', '80px', '100px', '100px', '100px']}
    cellKinds={['long', 'medium', 'medium', 'badge', 'badge', 'badge', 'medium', 'medium', 'badge']}
  />,
)
const productsFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['48px', '2fr', '1fr', '100px', '100px', '120px']}
    cellKinds={['icon', 'long', 'medium', 'badge', 'badge', 'money']}
    doubleLineColumns={[1]}
  />,
)
const inventoryFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['48px', '1.5fr', '1fr', '80px', '80px', '80px', '80px', '80px', '100px', '100px']}
    cellKinds={['icon', 'long', 'medium', 'medium', 'medium', 'medium', 'medium', 'medium', 'badge', 'badge']}
    doubleLineColumns={[1]}
  />,
)
const movementsFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['120px', '1fr', '1fr', '1fr', '80px', '100px', '100px', '100px', '120px']}
    cellKinds={['medium', 'long', 'medium', 'medium', 'badge', 'medium', 'medium', 'medium', 'medium']}
  />,
)
const categoriesFallback = withPagePad(<CardsPageSkeleton cards={6} />)
const locationsFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['1.2fr', '1fr', '1fr', '100px', '100px']}
    cellKinds={['long', 'medium', 'medium', 'badge', 'badge']}
  />,
)
const procurementFallback = withPagePad(<ProcurementPageSkeleton />)
const catalogSyncFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['1.5fr', '1.2fr', '1fr', '100px', '120px']}
    cellKinds={['long', 'long', 'medium', 'badge', 'badge']}
    doubleLineColumns={[0]}
  />,
)
const stockSyncFallback = withPagePad(
  <TablePageSkeleton
    columnWidths={['1.5fr', '1fr', '100px', '120px']}
    cellKinds={['long', 'medium', 'badge', 'medium']}
  />,
)
const wmsStationFallback = withPagePad(<WmsStationSkeleton />)
const wmsPackFallback = withPagePad(<WmsPackStationSkeleton />)
const wmsPickBoardFallback = withPagePad(<WmsPickBoardSkeleton />)
const wmsLabelsFallback = withPagePad(<TwoPanelFormSkeleton />)
const warehouseLayoutFallback = withPagePad(<WarehouseLayoutSkeleton />)
const wmsStructureFallback = withPagePad(<WmsStructureSkeleton />)
const wmsLocationsFallback = withPagePad(<WmsLocationsSkeleton />)
const analyticsFallback = withPagePad(<AnalyticsPageSkeleton />)
const analyticsHubFallback = withPagePad(<AnalyticsHubSkeleton />)
const financeFallback = withPagePad(<FinanceSkeleton />)
const settingsShellFallback = withPagePad(<SettingsShellSkeleton />)
const aiChatFallback = <AiChatSkeleton />
const posSellFallback = withPagePad(<PosSellSkeleton />)

function LazySettings({
  children,
  variant = 'form',
  withHeader = true,
  sections = 1,
}: {
  children: ReactNode
  variant?: 'inventory' | 'form' | 'team'
  /** false for sub-pages rendered under a group layout that already shows the header. */
  withHeader?: boolean
  sections?: number
}) {
  return (
    <Suspense fallback={<SettingsPageSkeleton variant={variant} withHeader={withHeader} sections={sections} />}>
      {children}
    </Suspense>
  )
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

/** Galerie du design system : dev ou propriétaire uniquement. */
function UiGalleryGate() {
  const { user } = useAuth()
  const allowed = import.meta.env.DEV || user?.membershipRole === 'OWNER'
  if (!allowed) return <Navigate to="/app/orders" replace />
  return <UiGalleryPage />
}

/** Moved page: same query string (filters) at the new URL. */
function RedirectKeepSearch({ to }: { to: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={`${to}${search}${hash}`} replace />
}

/** Ancienne URL /app/apps/:provider → Réglages → Livraison / {provider}. */
function AppsProviderRedirect() {
  const { provider = '' } = useParams()
  return <Navigate to={`/app/settings/livraison/${provider}`} replace />
}

const router = createBrowserRouter([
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
        element: (
          <Suspense fallback={null}>
            <SignupCompletePage />
          </Suspense>
        ),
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
              <Suspense fallback={<ShellSkeleton />}>
                <UseAdminPortalPage />
              </Suspense>
            ),
          },
          { path: '/', element: <HomeRedirect /> },
          {
            path: '/app/ai',
            element: (
              <Suspense fallback={aiChatFallback}>
                <AiFullscreenPage />
              </Suspense>
            ),
          },
          {
            path: '/app/ai/:conversationId',
            element: (
              <Suspense fallback={aiChatFallback}>
                <AiFullscreenPage />
              </Suspense>
            ),
          },
          {
            path: '/app/pos',
            element: (
              <PermissionGate anyOf={['pos.sell', 'pos.settings']}>
                <Suspense fallback={<ShellSkeleton />}>
                  <PosLayout />
                </Suspense>
              </PermissionGate>
            ),
            children: [
              {
                index: true,
                element: (
                  <Suspense fallback={posSellFallback}>
                    <PosSellPage />
                  </Suspense>
                ),
              },
              {
                path: 'encaisser',
                element: (
                  <Suspense fallback={posSellFallback}>
                    <PosCheckoutPage />
                  </Suspense>
                ),
              },
              {
                path: 'ventes',
                element: (
                  <Suspense fallback={posSellFallback}>
                    <PosSalesPage />
                  </Suspense>
                ),
              },
              {
                path: 'ventes/:id',
                element: (
                  <Suspense fallback={posSellFallback}>
                    <PosSaleDetailPage />
                  </Suspense>
                ),
              },
              {
                path: 'produits',
                element: (
                  <Suspense fallback={posSellFallback}>
                    <PosProductsPage />
                  </Suspense>
                ),
              },
              {
                path: 'reglages',
                element: (
                  <PermissionGate anyOf={['pos.settings']}>
                    <Suspense fallback={posSellFallback}>
                      <PosSettingsPage />
                    </Suspense>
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
                  <LazyOutlet
                    fallback={
                      <div className="p-4">
                        <HomePageSkeleton />
                      </div>
                    }
                  >
                    <HomePage />
                  </LazyOutlet>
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
                  <PermissionGate anyOf={['orders.view']}>
                    <LazyOutlet fallback={ordersFallback}>
                      <OrdersPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/confirmation',
                // Eager : page agent principale — évite Suspense + chunk au reload.
                element: (
                  <PermissionGate anyOf={['confirmation.view']}>
                    <ConfirmationPage />
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/mes-points',
                element: (
                  <PermissionGate anyOf={['confirmation.view']}>
                    <LazyOutlet fallback={mesPointsFallback}>
                      <MyUpsellPointsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/supervision',
                element: (
                  <PermissionGate anyOf={['supervision.view']}>
                    <LazyOutlet fallback={supervisionFallback}>
                      <ConfirmationSupervisorPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/returns',
                element: (
                  <PermissionGate anyOf={['returns.view']}>
                    <LazyOutlet fallback={returnsFallback}>
                      <ReturnsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/manifests',
                element: (
                  <PermissionGate anyOf={['manifests.view']}>
                    <LazyOutlet fallback={manifestsFallback}>
                      <ManifestsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'orders/lots',
                element: (
                  <PermissionGate anyOf={['delivery.view', 'orders.view', 'manifests.view']}>
                    <LazyOutlet fallback={lotsFallback}>
                      <LotsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/inventory',
                element: (
                  <PermissionGate anyOf={['inventory.view']}>
                    <LazyOutlet fallback={inventoryFallback}>
                      <InventoryPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/approvisionnement/fournisseurs',
                element: (
                  <PermissionGate anyOf={['procurement.view']}>
                    <LazyOutlet fallback={procurementFallback}>
                      <SuppliersPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/approvisionnement/bons-de-commande',
                element: (
                  <PermissionGate anyOf={['procurement.view']}>
                    <LazyOutlet fallback={procurementFallback}>
                      <PurchaseOrdersPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/approvisionnement/receptions',
                element: (
                  <PermissionGate anyOf={['procurement.view']}>
                    <LazyOutlet fallback={procurementFallback}>
                      <ReceiptsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/movements',
                element: (
                  <PermissionGate anyOf={['inventory.view']}>
                    <LazyOutlet fallback={movementsFallback}>
                      <MovementsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/stock-sync',
                element: (
                  <PermissionGate anyOf={['inventory.view']}>
                    <LazyOutlet fallback={stockSyncFallback}>
                      <StockSyncPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/categories',
                element: (
                  <PermissionGate anyOf={['products.view']}>
                    <LazyOutlet fallback={categoriesFallback}>
                      <CategoriesPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/locations',
                element: (
                  <PermissionGate anyOf={['inventory.view']}>
                    <LazyOutlet fallback={locationsFallback}>
                      <LocationsRoute />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/structure',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'wms.view', 'wms.layout']}>
                    <LazyOutlet fallback={wmsStructureFallback}>
                      <WmsStructurePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/map',
                element: VISUAL_DESIGNER ? (
                  <PermissionGate anyOf={['inventory.view', 'wms.view', 'wms.layout']}>
                    <LazyOutlet fallback={warehouseLayoutFallback}>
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
                  <PermissionGate anyOf={['wms.layout', 'inventory.adjust']}>
                    <LazyOutlet fallback={warehouseLayoutFallback}>
                      <WmsWarehouseRedirect mode="design" />
                    </LazyOutlet>
                  </PermissionGate>
                ) : (
                  <Navigate to="/app/wms/structure" replace />
                ),
              },
              {
                path: 'wms/pick',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsPickBoardFallback}>
                      <WmsPickPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/pick/wave/:waveId/sort',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsWavePage mode="sort" />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/pick/wave/:waveId',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsWavePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/pick/:taskId',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsPickPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/pack',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsPackFallback}>
                      <WmsPackPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/putaway',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsPutawayPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/dotations',
                element: (
                  <PermissionGate anyOf={['wms.handouts.manage']}>
                    <LazyOutlet fallback={<WmsHandoutsSkeleton />}>
                      <WmsHandoutsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              // Équipe entrepôt (performance) moved to Analytique.
              {
                path: 'wms/team',
                element: <RedirectKeepSearch to="/app/analytics/entrepot" />,
              },
              {
                path: 'wms/locations',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'wms.view']}>
                    {VISUAL_DESIGNER ? (
                      <LazyOutlet fallback={locationsFallback}>
                        <WmsLocationsPage />
                      </LazyOutlet>
                    ) : (
                      <LazyOutlet fallback={wmsLocationsFallback}>
                        <WmsStructureLocationsPage />
                      </LazyOutlet>
                    )}
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/warehouses/:warehouseId/layout',
                element: WarehouseLayoutPage ? (
                  <PermissionGate anyOf={['inventory.view', 'wms.view', 'wms.layout']}>
                    <LazyOutlet fallback={warehouseLayoutFallback}>
                      <WarehouseLayoutPage />
                    </LazyOutlet>
                  </PermissionGate>
                ) : (
                  <Navigate to="/app/wms/structure" replace />
                ),
              },
              {
                path: 'wms/labels',
                element: (
                  <PermissionGate anyOf={['wms.labels', 'inventory.view']}>
                    <LazyOutlet fallback={wmsLabelsFallback}>
                      <WmsLabelsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/counts',
                element: (
                  <PermissionGate anyOf={['wms.counts', 'inventory.adjust']}>
                    <LazyOutlet fallback={inventoryFallback}>
                      <InventoryPage mode="counts" />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/move',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsMovePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'wms/putaway/:taskId',
                element: (
                  <PermissionGate anyOf={['inventory.view', 'inventory.adjust']}>
                    <LazyOutlet fallback={wmsStationFallback}>
                      <WmsPutawayPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'products/catalog-sync',
                element: (
                  <PermissionGate anyOf={['products.view']}>
                    <LazyOutlet fallback={catalogSyncFallback}>
                      <CatalogSyncPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              // Ancienne URL « Produits à lier » → Synchronisation catalogue.
              {
                path: 'products/unmapped',
                element: <Navigate to="/app/products/catalog-sync" replace />,
              },
              {
                path: 'products',
                element: (
                  <PermissionGate anyOf={['products.view']}>
                    <LazyOutlet fallback={productsFallback}>
                      <ProductsPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
                children: [{ path: ':id' }],
              },
              {
                path: 'analytics',
                element: (
                  <PermissionGate anyOf={['analytics.view', 'finance.view', 'wms.team.view', 'wms.all_warehouses']}>
                    <LazyOutlet fallback={analyticsHubFallback}>
                      <AnalyticsHubPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'analytics/entrepot',
                element: (
                  <PermissionGate anyOf={['wms.team.view', 'wms.all_warehouses']}>
                    <LazyOutlet fallback={<WmsTeamSkeleton />}>
                      <WmsTeamPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'analytics/finance',
                element: (
                  <PermissionGate anyOf={['finance.view']}>
                    <LazyOutlet fallback={financeFallback}>
                      <FinancePage section="rapports" />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              // Finance reports moved to Analytique.
              {
                path: 'finance/rapports',
                element: <RedirectKeepSearch to="/app/analytics/finance" />,
              },
              {
                path: 'analytics/:reportPath',
                element: (
                  <PermissionGate anyOf={['analytics.view']}>
                    <LazyOutlet fallback={analyticsFallback}>
                      <AnalyticsReportPage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              {
                path: 'finance',
                element: <Navigate to="/app/finance/vue-ensemble" replace />,
              },
              {
                path: 'finance/:section',
                element: (
                  <PermissionGate anyOf={['finance.view']}>
                    <LazyOutlet fallback={financeFallback}>
                      <FinancePage />
                    </LazyOutlet>
                  </PermissionGate>
                ),
              },
              // Anciennes URL Applications : les boutiques vivent dans
              // Réglages → Canaux, les transporteurs dans Réglages → Livraison.
              {
                path: 'apps',
                element: <Navigate to="/app/settings/livraison?tab=transporteurs" replace />,
              },
              {
                path: 'apps/shopify',
                element: <Navigate to="/app/settings/canaux" replace />,
              },
              {
                path: 'apps/woocommerce',
                element: <Navigate to="/app/settings/canaux" replace />,
              },
              {
                path: 'apps/:provider',
                element: <AppsProviderRedirect />,
              },
              {
                path: 'settings',
                element: (
                  <LazyOutlet fallback={settingsShellFallback}>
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
                    path: 'canaux',
                    element: (
                      <LazySettings>
                        <ChannelsGroupLayout />
                      </LazySettings>
                    ),
                    children: [
                      {
                        index: true,
                        element: (
                          <LazySettings>
                            <SettingsBoutiquesPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'canaux-vente',
                        element: (
                          <LazySettings>
                            <SettingsSalesChannelsPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'canaux-vente/:channelId',
                        element: (
                          <LazySettings>
                            <SettingsChannelConnectionPage />
                          </LazySettings>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'integrations',
                    element: (
                      <LazySettings>
                        <SettingsIntegrationsCatalogPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'integrations/connexions',
                    element: (
                      <LazySettings>
                        <SettingsIntegrationsConnectionsPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'integrations/p/:provider',
                    element: (
                      <LazySettings>
                        <SettingsIntegrationDetailPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'users',
                    element: (
                      <PermissionGate anyOf={['users.manage']}>
                        <LazySettings variant="team">
                          <SettingsUsersPage />
                        </LazySettings>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'teams',
                    element: (
                      <PermissionGate anyOf={['users.manage']}>
                        <LazySettings variant="team">
                          <SettingsTeamsPage />
                        </LazySettings>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'presence',
                    element: (
                      <PermissionGate anyOf={['users.manage']}>
                        <LazySettings>
                          <SettingsPresencePage />
                        </LazySettings>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'assistant-ia',
                    element: (
                      <PermissionGate anyOf={['users.manage']}>
                        <LazySettings>
                          <SettingsAiAccessPage />
                        </LazySettings>
                      </PermissionGate>
                    ),
                  },
                  {
                    path: 'equipe',
                    element: <Navigate to="/app/settings/users" replace />,
                  },
                  {
                    path: 'workflow',
                    element: (
                      <PermissionGate anyOf={['orders.settings']}>
                        <LazySettings>
                          <WorkflowGroupLayout />
                        </LazySettings>
                      </PermissionGate>
                    ),
                    children: [
                      {
                        index: true,
                        element: (
                          <LazySettings>
                            <SettingsWorkflowPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'regles-stock',
                        element: <Navigate to="/app/settings/inventaire/regles-stock" replace />,
                      },
                      {
                        path: 'transporteurs',
                        element: (
                          <LazySettings>
                            <SettingsCarrierStagesPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'creation',
                        element: (
                          <LazySettings>
                            <SettingsOrderCreationPage />
                          </LazySettings>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'confirmation',
                    element: (
                      <LazySettings>
                        <ConfirmationGroupLayout />
                      </LazySettings>
                    ),
                    children: [
                      {
                        index: true,
                        element: (
                          <LazySettings>
                            <ConfirmationLegacyRedirect />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'horaires',
                        element: (
                          <LazySettings>
                            <SettingsConfirmationHorairesPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'file',
                        element: (
                          <LazySettings>
                            <SettingsConfirmationFilePage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'resultats',
                        element: (
                          <LazySettings>
                            <SettingsConfirmationResultatsPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'priorisation',
                        element: (
                          <LazySettings>
                            <SettingsConfirmationPriorisationPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'points',
                        element: (
                          <LazySettings>
                            <SettingsConfirmationPointsPage />
                          </LazySettings>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'inventaire',
                    element: (
                      <LazySettings variant="inventory">
                        <InventoryGroupLayout />
                      </LazySettings>
                    ),
                    children: [
                      {
                        index: true,
                        element: <Navigate to="/app/settings/inventaire/source" replace />,
                      },
                      {
                        path: 'source',
                        element: (
                          <LazySettings variant="inventory" withHeader={false} sections={3}>
                            <SettingsStockSourcePage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'regles-stock',
                        element: (
                          <PermissionGate anyOf={['orders.settings']}>
                            <LazySettings withHeader={false}>
                              <SettingsStockRulesPage />
                            </LazySettings>
                          </PermissionGate>
                        ),
                      },
                      {
                        path: 'alertes',
                        element: (
                          <LazySettings withHeader={false} sections={2}>
                            <SettingsStockAlertsPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'entrepot',
                        element: (
                          <LazySettings withHeader={false} sections={2}>
                            <SettingsWmsPage />
                          </LazySettings>
                        ),
                      },
                      {
                        path: 'codes-emplacements',
                        element: (
                          <LazySettings withHeader={false}>
                            <SettingsLocationCodesPage />
                          </LazySettings>
                        ),
                      },
                    ],
                  },
                  {
                    path: 'apparence',
                    element: (
                      <LazySettings>
                        <SettingsAppearancePage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'modules',
                    element: (
                      <LazySettings>
                        <SettingsModulesPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'notifications',
                    element: (
                      <LazySettings>
                        <SettingsNotificationsPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'securite',
                    element: (
                      <LazySettings>
                        <SettingsSecurityPage />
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
                  {
                    path: 'livraison/:provider',
                    element: (
                      <LazySettings>
                        <TenantAppDetailPage />
                      </LazySettings>
                    ),
                  },
                  {
                    path: 'activite',
                    element: (
                      <LazySettings>
                        <SettingsActivityPage />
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
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
