// i18n-ignore-file — CSV header aliases matched against user files, never rendered.
export type ImportFieldKey = 'title' | 'variant' | 'sku' | 'barcode' | 'price' | 'cost' | 'category' | 'stock'

/** En-têtes CSV/Excel reconnus (FR/EN) pour l’auto-mapping des colonnes à l’import. */
export const IMPORT_COLUMN_ALIASES: Record<ImportFieldKey, string[]> = {
  title: ['title', 'nom', 'name', 'produit', 'product', 'titre'],
  variant: ['variant', 'variante', 'option', 'taille', 'couleur'],
  sku: ['sku', 'reference', 'référence', 'ref', 'code'],
  barcode: ['barcode', 'code-barres', 'codebarres', 'ean', 'gtin'],
  price: ['price', 'prix', 'tarif', 'prix de vente'],
  cost: ['cost', 'cout', 'coût', "prix d'achat", 'achat'],
  category: ['category', 'categorie', 'catégorie', 'famille'],
  stock: ['stock', 'quantite', 'quantité', 'qty', 'qté', 'inventaire'],
}
