import { createHash } from 'crypto'
import { checkDelegation } from '@afterlead/shared'

import { mapTnGovernorate } from '../orders/tn-governorates'

/**
 * Why a scanned order cannot be sent to the chosen carrier. Checked at every scan and again right before sending,
 * so a wrong parcel is red from the first scan on. `warn` lines are still sent; `error` lines never are.
 */
export type ScanIssueCode =
  | 'cancelled'
  | 'stage'
  | 'sent'
  /** The parcel already exists at a carrier (created by the old flow): never sent again. */
  | 'sent_carrier'
  | 'no_carrier'
  /** The printed label is an older version (carrier changed since): reprint it. */
  | 'label_stale'
  | 'no_bags'
  | 'phone'
  | 'address'
  | 'zone'
  /** City / délégation missing while the carrier requires it. */
  | 'delegation'
  /** The délégation belongs to another gouvernorat (« La Marsa » under Ariana). */
  | 'delegation_mismatch'
  | 'cod'
  | 'changed'

export type ScanIssue = {
  code: ScanIssueCode
  severity: 'error' | 'warn'
  stage?: string
  carrier?: string
  delegation?: string
  governorate?: string
  actualGovernorate?: string
}

export type PrecheckOrder = {
  status: string
  cancelled: boolean
  customerPhone: string | null
  shippingAddress: string | null
  shippingGov: string | null
  shippingCity: string | null
  isCod: boolean
  /** COD amount to collect (0 when the order is not cash on delivery). */
  cod: number
  stageName?: string | null
  /** Name of the carrier that already holds a parcel for this order (old flow); null/absent = none. */
  sentAtCarrier?: string | null
  /** No carrier could be assigned. */
  carrierMissing?: boolean
  /** The printed label is no longer the current version. */
  labelStale?: boolean
}

/** A Tunisian mobile / landline number: 8 digits, with or without +216 / 216 / a leading 0. */
export function isValidTnPhone(raw: string | null | undefined): boolean {
  const digits = String(raw ?? '').replace(/\D/g, '')
  if (digits.length === 8) return true
  if (digits.length === 9 && digits.startsWith('0')) return true
  return digits.length === 11 && digits.startsWith('216')
}

/**
 * Governorate delivered by the carrier. `coveredGovs` = the governorates the carrier declared (Intigo regions once
 * synchronised); null = no list known, any real Tunisian governorate is accepted.
 */
export function isZoneCovered(
  gov: string | null | undefined,
  city: string | null | undefined,
  coveredGovs: ReadonlySet<string> | null,
): boolean {
  const canonical = mapTnGovernorate(gov) ?? mapTnGovernorate(city)
  if (!canonical) return false
  return coveredGovs ? coveredGovs.has(canonical) : true
}

/** What the packer must fix before this order can leave (null = ready). Order of the checks = order of urgency. */
export function precheckOrder(
  o: PrecheckOrder,
  opts: { coveredGovs: ReadonlySet<string> | null; sent?: boolean; requireDelegation?: boolean },
): ScanIssue | null {
  if (opts.sent) return { code: 'sent', severity: 'error' }
  if (o.cancelled || o.status === 'CANCELLED') return { code: 'cancelled', severity: 'error' }
  if (o.sentAtCarrier) return { code: 'sent_carrier', severity: 'error', carrier: o.sentAtCarrier }
  if (o.status !== 'CONFIRMED') return { code: 'stage', severity: 'error', stage: o.stageName ?? o.status }
  if (o.carrierMissing) return { code: 'no_carrier', severity: 'error' }
  if (o.labelStale) return { code: 'label_stale', severity: 'error' }
  if (!isValidTnPhone(o.customerPhone)) return { code: 'phone', severity: 'error' }
  if (!(o.shippingAddress ?? '').trim()) return { code: 'address', severity: 'error' }
  if (!isZoneCovered(o.shippingGov, o.shippingCity, opts.coveredGovs)) return { code: 'zone', severity: 'error' }
  if (opts.requireDelegation !== false && !(o.shippingCity ?? '').trim()) return { code: 'delegation', severity: 'error' }
  const zone = checkDelegation(o.shippingGov, o.shippingCity)
  if (zone.kind === 'elsewhere') {
    return {
      code: 'delegation_mismatch',
      severity: 'error',
      delegation: zone.delegation,
      governorate: zone.governorate,
      actualGovernorate: zone.actualGovernorate,
    }
  }
  if (o.isCod && !(o.cod > 0)) return { code: 'cod', severity: 'error' }
  return null
}

/** Fingerprint of what the carrier receives; a change since the scan turns the line orange. */
export function orderSnapshot(o: PrecheckOrder): string {
  const raw = [
    String(o.customerPhone ?? '').replace(/\D/g, ''),
    (o.shippingAddress ?? '').trim().toLowerCase(),
    (o.shippingGov ?? '').trim().toLowerCase(),
    (o.shippingCity ?? '').trim().toLowerCase(),
    o.isCod ? o.cod.toFixed(3) : 'prepaid',
  ].join('|')
  return createHash('sha1').update(raw).digest('hex').slice(0, 16)
}

/** The same sentence the screen shows, for the places that only keep text (line error, activity). */
export function issueSentence(issue: ScanIssue, carrierName: string): string {
  switch (issue.code) {
    case 'cancelled':
      return 'Commande annulée : retirez-la du lot.'
    case 'stage':
      return `Commande déplacée (${issue.stage ?? '—'}) : retirez-la du lot.`
    case 'sent':
      return 'Déjà envoyée au transporteur.'
    case 'sent_carrier':
      return `Déjà envoyé à ${issue.carrier ?? carrierName} : ne sera pas renvoyé.`
    case 'no_carrier':
      return 'Aucun transporteur : choisissez-en un dans la liste.'
    case 'label_stale':
      return 'Étiquette périmée : réimprimez-la.'
    case 'no_bags':
      return 'Plus de sac réservé : retirez-la du lot.'
    case 'phone':
      return 'Téléphone invalide : corrigez-le (8 chiffres).'
    case 'address':
      return 'Adresse manquante : ajoutez-la.'
    case 'zone':
      return `Zone non couverte par ${carrierName} : corrigez le gouvernorat ou changez de transporteur.`
    case 'delegation':
      return 'Délégation manquante : renseignez la ville / délégation.'
    case 'delegation_mismatch':
      return `« ${issue.delegation ?? ''} » est dans le gouvernorat ${issue.actualGovernorate ?? '—'}, pas ${issue.governorate ?? '—'} : corrigez l’adresse.`
    case 'cod':
      return 'Montant à encaisser à 0 : corrigez la commande.'
    case 'changed':
      return 'Commande modifiée depuis le scan : vérifiez-la.'
  }
}
