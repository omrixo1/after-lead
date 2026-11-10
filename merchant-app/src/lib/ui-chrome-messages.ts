/**
 * Shared chrome (menus, sidebar flyouts) — FR / EN / AR.
 * Spread into `i18n.ts` messages so MessageKey stays unified.
 */
export const UI_CHROME_I18N = {
  fr: {
    'uiChrome.menu.search': 'Rechercher…',
    'uiChrome.menu.noResults': 'Aucun résultat',
  },
  en: {
    'uiChrome.menu.search': 'Search…',
    'uiChrome.menu.noResults': 'No results',
  },
  ar: {
    'uiChrome.menu.search': 'بحث…',
    'uiChrome.menu.noResults': 'لا توجد نتائج',
  },
} as const
