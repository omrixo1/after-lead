/** Global marque switcher + shared brand UI copy — FR / EN / AR. */
export const BRAND_I18N = {
  fr: {
    'brandFilter.label': 'Marque',
    'brandFilter.all': 'Toutes les marques',
    'brandFilter.chip': 'Marque : {name}',
    'channelsUi.shops.senderMf': 'Matricule fiscal (MF)',
    'channelsUi.shops.senderMfPh': 'Optionnel — sinon celui de l’Entreprise',
    'channelsUi.shops.col.mf': 'MF',
  },
  en: {
    'brandFilter.label': 'Brand',
    'brandFilter.all': 'All brands',
    'brandFilter.chip': 'Brand: {name}',
    'channelsUi.shops.senderMf': 'Tax ID (MF)',
    'channelsUi.shops.senderMfPh': 'Optional — falls back to Company',
    'channelsUi.shops.col.mf': 'Tax ID',
  },
  ar: {
    'brandFilter.label': 'العلامة',
    'brandFilter.all': 'كل العلامات',
    'brandFilter.chip': 'العلامة: {name}',
    'channelsUi.shops.senderMf': 'المعرف الجبائي (MF)',
    'channelsUi.shops.senderMfPh': 'اختياري — وإلا معرّف الشركة',
    'channelsUi.shops.col.mf': 'MF',
  },
} as const
