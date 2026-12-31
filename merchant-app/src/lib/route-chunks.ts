/**
 * Code-split loaders shared by the router (`lazy`) and the sidebar hover/focus prefetch, so a
 * prefetched chunk is the exact module the route renders.
 */
export const loadHomePage = () => import('@/pages/home/HomePage')
export const loadCalendarPage = () => import('@/pages/calendar/CalendarPage')
export const loadOrdersWorkspacePage = () => import('@/pages/orders/OrdersWorkspacePage')
export const loadExpeditionPage = () => import('@/pages/expedition/ExpeditionPage')
export const loadReturnsPage = () => import('@/pages/orders/ReturnsPage')
export const loadAnalyticsWorkspacePage = () => import('@/pages/analytics/AnalyticsWorkspacePage')
export const loadFinancePage = () => import('@/pages/finance/FinancePage')
export const loadHrPage = () => import('@/pages/hr/HrPage')
export const loadHrEmployeesPage = () => import('@/pages/hr/HrEmployeesPage')
export const loadHrLeavesPage = () => import('@/pages/hr/HrLeavesPage')
export const loadHrPresencePage = () => import('@/pages/hr/HrPresencePage')
export const loadHrPayrollPage = () => import('@/pages/hr/HrPayrollPage')
export const loadHrSettingsPage = () => import('@/pages/hr/HrSettingsPage')
export const loadCatalogWorkspacePage = () => import('@/pages/products/CatalogWorkspacePage')
export const loadStockWorkspacePage = () => import('@/pages/products/StockWorkspacePage')
export const loadPurchasingWorkspacePage = () => import('@/pages/products/PurchasingWorkspacePage')
export const loadWmsPreparationPage = () => import('@/pages/wms/WmsPreparationPage')
export const loadWmsReceptionPage = () => import('@/pages/wms/WmsReceptionPage')
export const loadSettingsLayout = () => import('@/pages/settings/SettingsPage')
export const loadSettingsAccountWorkspace = () => import('@/pages/settings/SettingsAccountWorkspace')
export const loadSettingsCompanyWorkspace = () => import('@/pages/settings/SettingsCompanyWorkspace')
export const loadSettingsBrandsWorkspace = () => import('@/pages/settings/SettingsBrandsWorkspace')
export const loadSettingsTeamWorkspace = () => import('@/pages/settings/SettingsTeamWorkspace')
export const loadSettingsTeamEditorPage = () => import('@/pages/settings/SettingsTeamEditorPage')
export const loadSettingsAiAccessPage = () => import('@/pages/settings/SettingsAiAccessPage')
export const loadSettingsActivityPage = () => import('@/pages/settings/SettingsActivityPage')
export const loadSettingsShippingPage = () => import('@/pages/settings/SettingsShippingPage')
export const loadWorkflowGroupLayout = () => import('@/pages/settings/WorkflowGroupLayout')
export const loadWorkflowPage = () => import('@/pages/settings/WorkflowPage')
export const loadSettingsOrderCreationPage = () => import('@/pages/settings/SettingsOrderCreationPage')
export const loadSettingsCarrierStagesPage = () => import('@/pages/settings/SettingsCarrierStagesPage')
export const loadConfirmationGroupLayout = () =>
  import('@/pages/settings/confirmation/ConfirmationGroupLayout')
export const loadSettingsConfirmationHorairesPage = () =>
  import('@/pages/settings/confirmation/SettingsConfirmationHorairesPage')
export const loadSettingsConfirmationFilePage = () =>
  import('@/pages/settings/confirmation/SettingsConfirmationFilePage')
export const loadSettingsConfirmationResultatsPage = () =>
  import('@/pages/settings/confirmation/SettingsConfirmationResultatsPage')
export const loadSettingsConfirmationPriorisationPage = () =>
  import('@/pages/settings/confirmation/SettingsConfirmationPriorisationPage')
export const loadSettingsConfirmationPointsPage = () =>
  import('@/pages/settings/confirmation/SettingsConfirmationPointsPage')
export const loadInventoryGroupLayout = () => import('@/pages/settings/inventory/InventoryGroupLayout')
export const loadSettingsStockSourcePage = () =>
  import('@/pages/settings/inventory/SettingsStockSourcePage')
export const loadSettingsStockAlertsPage = () =>
  import('@/pages/settings/inventory/SettingsStockAlertsPage')
export const loadSettingsStockRulesPage = () => import('@/pages/settings/SettingsStockRulesPage')
export const loadSettingsWmsPage = () => import('@/pages/settings/inventory/SettingsWmsPage')
export const loadSettingsLocationCodesPage = () =>
  import('@/pages/settings/inventory/SettingsLocationCodesPage')
export const loadSettingsWarehousesPage = () =>
  import('@/pages/settings/inventory/SettingsWarehousesPage')
export const loadChannelsGroupLayout = () => import('@/pages/settings/ChannelsGroupLayout')
export const loadSettingsChannelConnectionPage = () =>
  import('@/pages/settings/SettingsChannelConnectionPage')
export const loadSettingsIntegrationDetailPage = () =>
  import('@/pages/settings/SettingsIntegrationDetailPage')

/** All Réglages route chunks — warmed when the settings layout mounts (idle). */
export const SETTINGS_CHUNK_LOADERS = [
  loadSettingsLayout,
  loadSettingsAccountWorkspace,
  loadSettingsCompanyWorkspace,
  loadSettingsBrandsWorkspace,
  loadSettingsTeamWorkspace,
  loadSettingsAiAccessPage,
  loadSettingsActivityPage,
  loadSettingsShippingPage,
  loadWorkflowGroupLayout,
  loadWorkflowPage,
  loadSettingsOrderCreationPage,
  loadSettingsCarrierStagesPage,
  loadConfirmationGroupLayout,
  loadSettingsConfirmationHorairesPage,
  loadSettingsConfirmationFilePage,
  loadSettingsConfirmationResultatsPage,
  loadSettingsConfirmationPriorisationPage,
  loadSettingsConfirmationPointsPage,
  loadInventoryGroupLayout,
  loadSettingsStockSourcePage,
  loadSettingsStockAlertsPage,
  loadSettingsStockRulesPage,
  loadSettingsWmsPage,
  loadSettingsLocationCodesPage,
  loadSettingsWarehousesPage,
  loadChannelsGroupLayout,
  loadSettingsChannelConnectionPage,
  loadSettingsIntegrationDetailPage,
] as const
