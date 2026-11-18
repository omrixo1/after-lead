import { isInternalDeliveryEnabled } from '../../common/feature-flags'
import { EMPTY_CAPABILITIES, type AppCatalogMeta } from './app-adapter.interface'

function soonCarrier(key: string, displayName: string, description: string): AppCatalogMeta {
  return {
    key,
    displayName,
    logo: '/apps/carrier.svg',
    category: 'carrier',
    section: 'fulfillment',
    group: 'carrier',
    authType: 'api_key',
    description,
    comingSoon: true,
    capabilities: EMPTY_CAPABILITIES,
  }
}

/** Entrées fulfillment déclarées à part des canaux de vente. Les vrais CarrierAdapter s’y branchent plus tard. */
export function fulfillmentCatalogEntries(): AppCatalogMeta[] {
  const internalOn = isInternalDeliveryEnabled()
  return [
    {
      key: 'intigo',
      displayName: 'Intigo',
      logo: '/apps/intigo.png',
      category: 'carrier',
      section: 'fulfillment',
      group: 'carrier',
      authType: 'api_key',
      description: 'Livraison de colis partout en Tunisie, paiement à la livraison et suivi en temps réel.',
      comingSoon: false,
      capabilities: EMPTY_CAPABILITIES,
    },
    soonCarrier(
      'first_delivery',
      'First Delivery',
      'Livraison partout en Tunisie, avec suivi du colis.',
    ),
    soonCarrier('aramex', 'Aramex', 'Livraison en Tunisie et à l’international.'),
    {
      key: 'shipper',
      displayName: 'Shipper',
      logo: '/apps/shipper.svg',
      // Delivery carrier (not a 3PL fulfillment center): listed under Transporteurs.
      category: 'carrier',
      section: 'fulfillment',
      group: 'carrier',
      authType: 'api_key',
      description: 'Livraison COD partout en Tunisie via le réseau Shipper.',
      comingSoon: false,
      capabilities: EMPTY_CAPABILITIES,
    },
    {
      key: 'internal',
      displayName: 'Livraison interne',
      logo: '/apps/carrier.svg',
      category: 'fulfillment',
      section: 'fulfillment',
      group: 'internal',
      authType: 'api_key',
      description: 'Vos propres livreurs livrent et encaissent à la livraison.',
      comingSoon: !internalOn,
      capabilities: EMPTY_CAPABILITIES,
    },
    {
      key: 'fulfillment_center',
      displayName: 'Entrepôt partenaire',
      logo: '/apps/carrier.svg',
      category: 'fulfillment',
      section: 'fulfillment',
      group: 'center',
      authType: 'api_key',
      description: 'Un entrepôt partenaire prépare et expédie vos commandes.',
      comingSoon: true,
      capabilities: EMPTY_CAPABILITIES,
    },
  ]
}
