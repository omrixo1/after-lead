import { formatOrderPreparationWarehouse } from '@/lib/order-preparation-warehouse-label'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import {
  formatShippingShort,
  type CodConfirmationStatus,
  type CodOrderConfirmation,
  type ShopifyOrder,
} from '@/lib/shopify-api'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

function shopifyFinancialLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    pending: 'En attente',
    authorized: 'Autorisé',
    paid: 'Payé',
    partially_paid: 'Partiellement payé',
    refunded: 'Remboursé',
    voided: 'Annulé',
    unpaid: 'Non payé',
    partially_refunded: 'Partiellement remboursé',
  }
  return map[s] ?? raw
}

function shopifyFulfillmentLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    fulfilled: 'Expédiée',
    partial: 'Partielle',
    restocked: 'Restockée',
    unfulfilled: 'Non expédiée',
    on_hold: 'En attente',
    scheduled: 'Planifiée',
    open: 'Ouverte',
  }
  return map[s] ?? raw
}

function formatOrderTotal(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return `${order.total_price} ${order.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: order.currency || 'TND',
    }).format(n)
  } catch {
    return `${order.total_price} ${order.currency}`
  }
}

function statusLabel(status: CodConfirmationStatus): string {
  if (status === 'pending') return 'En attente'
  if (status === 'called') return 'Appelé'
  if (status === 'callback_scheduled') return 'Rappel planifié'
  if (status === 'unreachable') return 'Injoignable'
  if (status === 'busy') return 'Occupé'
  if (status === 'wrong_number') return 'Mauvais numéro'
  if (status === 'other') return 'Autre'
  if (status === 'disqualified') return 'Annulée'
  if (status === 'duplicate') return 'Doublon'
  if (status === 'confirmed') return 'Confirmé'
  if (status === 'cancelled') return 'Annulé'
  if (status === 'returned') return 'Retournée'
  if (status === 'shipped') return 'Expédiée'
  return 'Pas de réponse'
}

const disqualLabels: Record<string, string> = {
  contre_indication:
    'Contre-indication : maladie cardiovasculaire, asthme, sous anti-dépresseurs, femme enceinte et allaitante, maladie gastrique',
  commande_test: 'Commande test',
  client_annule_commande: 'Le client a annulé la commande',
  produit_hors_stock: 'Produit hors stock',
  client_non_serieux: "Client n'est pas sérieux",
  client_change_davis: "Client a changé d'avis",
  produit_non_conforme: 'Produit non conforme à ses besoins',
  tentatives_appel_max: "Tentatives d'appel maximum atteintes",
}

function labelDisqual(slug: string | null | undefined): string {
  if (!slug?.trim()) return '—'
  return disqualLabels[slug] ?? slug
}

function addressLines(
  addr: ShopifyOrder['shipping_address'] | ShopifyOrder['billing_address'] | null | undefined,
): string[] {
  if (!addr) return []
  const lines: string[] = []
  const name = [addr.first_name, addr.last_name].filter(Boolean).join(' ').trim()
  if (name) lines.push(name)
  if (addr.address1?.trim()) lines.push(addr.address1.trim())
  if (addr.address2?.trim()) lines.push(addr.address2.trim())
  const cityLine = [addr.zip, addr.city].filter(Boolean).join(' ').trim()
  if (cityLine) lines.push(cityLine)
  const region = [addr.province, addr.country].filter(Boolean).join(', ').trim()
  if (region) lines.push(region)
  if (addr.phone?.trim()) lines.push(`Tél. ${addr.phone.trim()}`)
  return lines
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildPrintableHtml(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
): string {
  const email = order.email?.trim() || order.customer?.email?.trim() || '—'
  const ship = addressLines(order.shipping_address)
  const bill = addressLines(order.billing_address ?? null)
  const addressesDiffer = bill.length > 0 && bill.join('\n') !== ship.join('\n')
  const utmSource = order.utmSource?.trim()
  const utmMedium = order.utmMedium?.trim()
  const utmCampaign = order.utmCampaign?.trim()

  const blocks: string[] = []
  blocks.push(`<h1 style="font-size:18px;margin:0 0 8px;">Commande ${escapeHtml(order.name)}</h1>`)
  blocks.push(`<p style="margin:0 0 16px;color:#444;font-size:13px;">Shopify nº ${order.id} · ${escapeHtml(dtf.format(new Date(order.created_at)))}</p>`)

  blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Commande Shopify</h2>')
  blocks.push('<table style="font-size:12px;border-collapse:collapse;width:100%;max-width:520px;">')
  const row = (k: string, v: string) =>
    `<tr><td style="padding:4px 8px 4px 0;color:#666;vertical-align:top;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(v)}</td></tr>`
  blocks.push(row('Paiement', shopifyFinancialLabel(order.financial_status)))
  blocks.push(row('Préparation', shopifyFulfillmentLabel(order.fulfillment_status)))
  blocks.push(row('Entrepôt', formatOrderPreparationWarehouse(order)))
  blocks.push(row('Total', formatOrderTotal(order)))
  blocks.push(row('E-mail', email))
  blocks.push('</table>')

  if (utmSource || utmMedium || utmCampaign) {
    blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Source marketing</h2>')
    blocks.push('<table style="font-size:12px;">')
    if (utmSource) blocks.push(row('Source', utmSource))
    if (utmMedium) blocks.push(row('Medium', utmMedium))
    if (utmCampaign) blocks.push(row('Campaign', utmCampaign))
    blocks.push('</table>')
  }

  blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Adresse de livraison</h2>')
  if (ship.length) {
    blocks.push(`<div style="font-size:12px;line-height:1.45;">${ship.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>`)
  } else {
    blocks.push(`<p style="font-size:12px;color:#666;">${escapeHtml(formatShippingShort(order))}</p>`)
  }

  if (addressesDiffer) {
    blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Facturation</h2>')
    blocks.push(`<div style="font-size:12px;line-height:1.45;">${bill.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>`)
  }

  blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Articles</h2>')
  if (order.line_items?.length) {
    blocks.push('<table style="font-size:12px;border-collapse:collapse;width:100%;border:1px solid #ddd;"><thead><tr style="background:#f5f5f5;"><th style="text-align:left;padding:6px 8px;">Qté</th><th style="text-align:left;padding:6px 8px;">Produit</th></tr></thead><tbody>')
    for (const li of order.line_items) {
      blocks.push(
        `<tr style="border-top:1px solid #eee;"><td style="padding:6px 8px;">${li.quantity}×</td><td style="padding:6px 8px;">${escapeHtml(li.title)}</td></tr>`,
      )
    }
    blocks.push('</tbody></table>')
  } else {
    blocks.push('<p style="font-size:12px;color:#666;">Aucune ligne.</p>')
  }

  blocks.push('<h2 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:16px 0 8px;">Fiche COD (ERP)</h2>')
  if (!conf) {
    blocks.push('<p style="font-size:12px;color:#666;">Aucune fiche COD.</p>')
  } else {
    blocks.push('<div style="font-size:12px;line-height:1.5;border:1px solid #e5e5e5;padding:12px;border-radius:8px;background:#fafafa;">')
    blocks.push(`<p><strong>Statut</strong> ${escapeHtml(statusLabel(conf.status))}</p>`)
    if (conf.status === 'disqualified' || conf.status === 'cancelled') {
      blocks.push(`<p><strong>Motif</strong> ${escapeHtml(labelDisqual(conf.disqualifiedReasonSlug))}</p>`)
    }
    if (conf.deliveryType != null) {
      blocks.push(
        `<p><strong>Livraison</strong> ${escapeHtml(codDeliveryTypeUiLabel(conf.deliveryType, fulfillmentSettings, order.fulfillmentConfigType ?? conf.fulfillmentConfigType))}</p>`,
      )
    }
    if (order.warehouseId?.trim() || order.warehouseName?.trim()) {
      blocks.push(
        `<p><strong>Entrepôt de préparation</strong> ${escapeHtml(formatOrderPreparationWarehouse(order))}</p>`,
      )
    }
    if (conf.scheduledCallAt) {
      blocks.push(`<p><strong>Rappel prévu</strong> ${escapeHtml(dtf.format(new Date(conf.scheduledCallAt)))}</p>`)
    }
    if (conf.customerName?.trim()) blocks.push(`<p><strong>Nom</strong> ${escapeHtml(conf.customerName.trim())}</p>`)
    if (conf.customerPhone?.trim()) blocks.push(`<p><strong>Tél.</strong> ${escapeHtml(conf.customerPhone.trim())}</p>`)
    if (conf.secondaryPhone?.trim())
      blocks.push(`<p><strong>Tél. secondaire</strong> ${escapeHtml(conf.secondaryPhone.trim())}</p>`)
    if (conf.addressLine2?.trim())
      blocks.push(`<p><strong>Compl. adresse</strong> ${escapeHtml(conf.addressLine2.trim())}</p>`)
    if (conf.notes?.trim()) blocks.push(`<p><strong>Notes</strong><br/>${escapeHtml(conf.notes.trim()).replace(/\n/g, '<br/>')}</p>`)
    if (conf.purchaseReason?.trim())
      blocks.push(`<p><strong>Motif d’achat</strong> ${escapeHtml(conf.purchaseReason.trim())}</p>`)
    blocks.push(`<p style="color:#666;font-size:11px;margin-top:12px;">Créée ${escapeHtml(dtf.format(new Date(conf.createdAt)))} · MAJ ${escapeHtml(dtf.format(new Date(conf.updatedAt)))}${conf.updatedByName?.trim() ? ` — ${escapeHtml(conf.updatedByName.trim())}` : ''}</p>`)
    blocks.push('</div>')
  }

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/><title>${escapeHtml(order.name)}</title></head><body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;">${blocks.join('')}</body></html>`
}

export function printOrderDetailsWindow(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
): void {
  const html = buildPrintableHtml(order, conf, fulfillmentSettings)
  const w = window.open('', '_blank')
  if (!w) return
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.focus()
  w.print()
}

export async function downloadOrderDetailsPdf(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
): Promise<void> {
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default

  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const margin = 40
  let y = 44
  const pageMax = 760
  const textWidth = 515

  const addParagraph = (text: string, fontSize = 10) => {
    doc.setFontSize(fontSize)
    const lines = doc.splitTextToSize(text, textWidth)
    for (const ln of lines) {
      if (y > pageMax) {
        doc.addPage()
        y = 44
      }
      doc.text(ln, margin, y)
      y += fontSize * 1.35
    }
    y += 6
  }

  const addHeading = (t: string) => {
    if (y > pageMax - 40) {
      doc.addPage()
      y = 44
    }
    doc.setFontSize(11)
    doc.setTextColor(80, 80, 80)
    doc.text(t, margin, y)
    y += 18
    doc.setTextColor(0, 0, 0)
  }

  doc.setFontSize(15)
  doc.setTextColor(58, 82, 38)
  doc.text(`Commande ${order.name}`, margin, y)
  y += 22
  doc.setFontSize(10)
  doc.setTextColor(60, 60, 60)
  doc.text(`Shopify nº ${order.id} · ${dtf.format(new Date(order.created_at))}`, margin, y)
  y += 28
  doc.setTextColor(0, 0, 0)

  addHeading('COMMANDE SHOPIFY')
  addParagraph(`Paiement : ${shopifyFinancialLabel(order.financial_status)}`)
  addParagraph(`Préparation : ${shopifyFulfillmentLabel(order.fulfillment_status)}`)
  addParagraph(`Entrepôt : ${formatOrderPreparationWarehouse(order)}`)
  addParagraph(`Total : ${formatOrderTotal(order)}`)
  const email = order.email?.trim() || order.customer?.email?.trim() || '—'
  addParagraph(`E-mail : ${email}`)

  const utmSource = order.utmSource?.trim()
  const utmMedium = order.utmMedium?.trim()
  const utmCampaign = order.utmCampaign?.trim()
  if (utmSource || utmMedium || utmCampaign) {
    addHeading('SOURCE MARKETING')
    if (utmSource) addParagraph(`Source : ${utmSource}`)
    if (utmMedium) addParagraph(`Medium : ${utmMedium}`)
    if (utmCampaign) addParagraph(`Campaign : ${utmCampaign}`)
  }

  addHeading('ADRESSE DE LIVRAISON')
  const ship = addressLines(order.shipping_address)
  if (ship.length) addParagraph(ship.join('\n'))
  else addParagraph(formatShippingShort(order))

  const bill = addressLines(order.billing_address ?? null)
  const addressesDiffer = bill.length > 0 && bill.join('\n') !== ship.join('\n')
  if (addressesDiffer) {
    addHeading('FACTURATION')
    addParagraph(bill.join('\n'))
  }

  addHeading('ARTICLES')
  if (order.line_items?.length) {
    if (y > pageMax - 80) {
      doc.addPage()
      y = 44
    }
    autoTable(doc, {
      startY: y,
      head: [['Qté', 'Produit']],
      body: order.line_items.map((li) => [String(li.quantity), li.title]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [58, 82, 38] },
      margin: { left: margin, right: margin },
    })
    const tableBottom = (doc as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY
    if (typeof tableBottom === 'number') y = tableBottom + 16
  } else {
    addParagraph('Aucune ligne.')
  }

  addHeading('FICHE COD (ERP)')
  if (!conf) {
    addParagraph('Aucune fiche COD.')
  } else {
    addParagraph(`Statut : ${statusLabel(conf.status)}`)
    if (conf.status === 'disqualified' || conf.status === 'cancelled') {
      addParagraph(`Motif d’annulation : ${labelDisqual(conf.disqualifiedReasonSlug)}`)
    }
    if (conf.deliveryType != null) {
      addParagraph(`Livraison : ${codDeliveryTypeUiLabel(conf.deliveryType, fulfillmentSettings, order.fulfillmentConfigType ?? conf.fulfillmentConfigType)}`)
    }
    if (order.warehouseId?.trim() || order.warehouseName?.trim()) {
      addParagraph(`Entrepôt de préparation : ${formatOrderPreparationWarehouse(order)}`)
    }
    if (conf.scheduledCallAt) addParagraph(`Rappel prévu : ${dtf.format(new Date(conf.scheduledCallAt))}`)
    if (conf.customerName?.trim()) addParagraph(`Nom (fiche) : ${conf.customerName.trim()}`)
    if (conf.customerPhone?.trim()) addParagraph(`Tél. (fiche) : ${conf.customerPhone.trim()}`)
    if (conf.secondaryPhone?.trim()) addParagraph(`Tél. secondaire : ${conf.secondaryPhone.trim()}`)
    if (conf.addressLine2?.trim()) addParagraph(`Compl. adresse : ${conf.addressLine2.trim()}`)
    if (conf.notes?.trim()) addParagraph(`Notes :\n${conf.notes.trim()}`)
    if (conf.purchaseReason?.trim()) addParagraph(`Motif d’achat : ${conf.purchaseReason.trim()}`)
    addParagraph(
      `Fiche créée : ${dtf.format(new Date(conf.createdAt))} · Dernière MAJ : ${dtf.format(new Date(conf.updatedAt))}${conf.updatedByName?.trim() ? ` — ${conf.updatedByName.trim()}` : ''}`,
      9,
    )
    if (typeof conf.callAttempts === 'number' && conf.callAttempts > 0) {
      addParagraph(`Tentatives d’appel : ${conf.callAttempts}`, 9)
    }
  }

  const safeName = order.name.replace(/[^\w.-]+/g, '_')
  doc.save(`commande-${safeName}.pdf`)
}
