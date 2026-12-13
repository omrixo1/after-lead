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
