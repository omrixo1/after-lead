# Tests transporteurs — smokes et commande unique

Deux niveaux de test, du plus sûr au plus réel. Les smokes sont en
**lecture seule** ; les tests « 1 commande » créent puis annulent un
vrai envoi (garde-fou obligatoire).

## 1. Smokes (lecture seule)

```bash
npm run shipper:smoke   # compte Shipper CONNECTED en base requis
npm run intigo:smoke    # INTIGO_API_KEY ou compte Intigo connecté
```

Ils refusent proprement de tourner sans clé/compte (code de sortie 1).
Shipper : pays/divisions, produits, commandes récentes (données
masquées). Intigo : adresses de ramassage, régions, statuts.

## 2. Test 1 commande (create → label → cancel)

```bash
# Shipper
CONFIRM_LIVE_ORDER_TEST=1 npm run shipper:order-test
# Intigo
CONFIRM_LIVE_ORDER_TEST=1 npm run intigo:order-test
```

Sans `CONFIRM_LIVE_ORDER_TEST=1`, les scripts refusent de tourner.

**Shipper** (`backend/scripts/shipper-order-test.ts`)
- Clé : `SHIPPER_API_KEY` ou compte connecté.
- Produit : `SHIPPER_TEST_VARIANT_ID`, sinon première variante du
  catalogue Shipper ; division : premier couple gouvernorat/délégation.
- Étapes : divisions → produit → `POST /orders` → relecture (étiquette :
  télécharge `label_url`/`waybill_url` si Shipper en renvoie une, sinon
  affiche le numéro de suivi — le bordereau s’imprime dans After Lead) →
  `POST /orders/{id}/cancel`. Si l’annulation échoue, le script le crie :
  annulez à la main dans le dashboard Shipper.
- Destinataire : `SHIPPER_TEST_NAME/_PHONE/_ADDRESS`.

**Intigo** (`backend/scripts/intigo-order-test.ts`)
- Clé : `INTIGO_API_KEY` ou compte connecté ; première adresse de
  ramassage utilisée (`pickup_index`).
- Étapes : pickups → `createBatchByName` (COD `INTIGO_TEST_PRICE`,
  défaut 10 DT, `cid` unique horodaté) → bordereau signé
  (`fetchBordereauHtml`) → `cancel` → relecture du statut.
- Destinataire : `INTIGO_TEST_NAME/_PHONE/_CITY/_ADDRESS`.

Dans les deux cas : vérifiez après coup dans le dashboard du
transporteur que le colis de test est bien annulé.
