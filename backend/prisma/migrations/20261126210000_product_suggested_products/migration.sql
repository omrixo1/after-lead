-- « Produits suggérés » (cross-sell dans « + Ajouter ») : jusqu'à 3 produits par produit, choisis par l'admin.
-- Additif : une colonne avec valeur par défaut constante (métadonnée seule, sans réécriture de la table).
ALTER TABLE "Product" ADD COLUMN "suggestedProductIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
