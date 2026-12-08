/**
 * Shared search-dropdown chrome (idle / empty / error) — FR / EN / AR.
 * Spread into `i18n.ts` so MessageKey stays unified.
 */
export const SEARCH_RESULTS_I18N = {
  fr: {
    'searchResults.idleHint': 'Tapez pour rechercher…',
    'searchResults.empty': 'Aucun produit pour « {query} »',
    'searchResults.emptyGeneric': 'Aucun résultat pour « {query} »',
    'searchResults.error': 'La recherche a échoué.',
    'searchResults.retry': 'Réessayer',
    'searchResults.loading': 'Recherche…',
  },
  en: {
    'searchResults.idleHint': 'Type to search…',
    'searchResults.empty': 'No products for “{query}”',
    'searchResults.emptyGeneric': 'No results for “{query}”',
    'searchResults.error': 'Search failed.',
    'searchResults.retry': 'Retry',
    'searchResults.loading': 'Searching…',
  },
  ar: {
    'searchResults.idleHint': 'اكتب للبحث…',
    'searchResults.empty': 'لا منتجات لـ « {query} »',
    'searchResults.emptyGeneric': 'لا نتائج لـ « {query} »',
    'searchResults.error': 'فشل البحث.',
    'searchResults.retry': 'إعادة المحاولة',
    'searchResults.loading': 'جاري البحث…',
  },
} as const
