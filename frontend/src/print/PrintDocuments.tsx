import { useEffect, useRef, useState } from 'react'

import { formatLabelPhone } from './build-print-html'
import type { PrintLabelRow, PrintLabelsPayload } from './types'

export { formatLabelPhone } from './build-print-html'

function money(n: number, decimals: number): string {
  return n.toFixed(decimals)
}

/** Texte mixte FR/AR — dir auto + plaintext, jamais tronqué au milieu d’un glyphe. */
function BiDi({
  children,
  className,
  as: Tag = 'div',
}: {
  children: React.ReactNode
  className?: string
  as?: 'div' | 'span' | 'td'
}) {
  return (
    <Tag className={className} dir="auto" style={{ unicodeBidi: 'plaintext' }}>
      {children}
    </Tag>
  )
}

function LabelCard({
  label,
  data,
}: {
  label: PrintLabelRow
  data: PrintLabelsPayload
}) {
  const phone = formatLabelPhone(label.customerPhone)
  const clientAddr = [label.shippingGov, label.shippingCity, label.shippingAddress]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(', ')
  const d = data.decimals
  const cur = label.currency || 'TND'
  const payText = label.isCod
    ? `Montant à payer : ${money(label.totalTtc, d)} ${cur}`
    : `PAYÉ — ${money(0, d)} ${cur}`

  return (
    <article className="label">
      <div className="top-codes">
        <div className="qr-cell">
          {label.qrSvg ? (
            <span className="svg-wrap" dangerouslySetInnerHTML={{ __html: label.qrSvg }} />
          ) : (
            <div className="qr-ph">QR</div>
          )}
        </div>
        <div className="bc-cell">
          {label.barcodeSvg ? (
            <span
              className="svg-wrap barcode-svg"
              dangerouslySetInnerHTML={{ __html: label.barcodeSvg }}
            />
          ) : null}
          <div className="tracking-sm">{label.trackingNumber}</div>
        </div>
      </div>
      <div className="cut-line" />

      <div className="header-box">
        <BiDi className="bon-title">Bon de livraison N° {label.trackingNumber}</BiDi>
        <div className="bon-meta">
          <span>Date : {label.dateLabel}</span>
          <BiDi as="span" className="livreur">
            Livreur {data.carrierName}
          </BiDi>
        </div>
      </div>

      <table className="party-table">
        <thead>
          <tr>
            <th>Expéditeur</th>
            <th>Client</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="party-cell">
              <BiDi className="party-name">{data.sender.name}</BiDi>
              <BiDi className="addr-sm">Adresse : {data.sender.address}</BiDi>
              {data.sender.mf?.trim() ? <div>MF : {data.sender.mf.trim()}</div> : null}
              <div>Tél : {formatLabelPhone(data.sender.phone)}</div>
            </td>
            <td className="party-cell">
              {label.customerName?.trim() ? (
                <BiDi className="client-name">{label.customerName.trim()}</BiDi>
              ) : null}
              {phone ? <div className="client-phone">{phone}</div> : null}
              {clientAddr ? <BiDi className="addr-sm">Adresse : {clientAddr}</BiDi> : null}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="lines-table">
        <colgroup>
          <col className="col-qty" />
          <col className="col-des" />
          <col className="col-pu" />
          <col className="col-tot" />
        </colgroup>
        <thead>
          <tr>
            <th>Qte</th>
            <th>Désignation</th>
            <th>P.U</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {label.lines.map((l, i) => (
            <tr key={i}>
              <td className="qty-black">
                <span>{l.qty}</span>
              </td>
              <BiDi as="td" className="des-cell">
                {l.title}
              </BiDi>
              <td className="num-cell">{money(l.unitPrice, d)}</td>
              <td className="num-cell">{money(l.lineTotal, d)}</td>
            </tr>
          ))}
          {label.linesOmitted > 0 ? (
            <tr>
              <td className="qty-plain">+</td>
              <td className="des-cell" colSpan={3}>
                +{label.linesOmitted} autres articles
              </td>
            </tr>
          ) : null}
          {label.shippingFee > 0 ? (
            <tr>
              <td className="qty-plain">#</td>
              <td className="des-cell">Frais de livraison</td>
              <td className="num-cell">{money(label.shippingFee, d)}</td>
              <td className="num-cell">{money(label.shippingFee, d)}</td>
            </tr>
          ) : null}
          {label.discount > 0 ? (
            <tr>
              <td className="qty-plain">—</td>
              <td className="des-cell">Remise</td>
              <td className="num-cell">−{money(label.discount, d)}</td>
              <td className="num-cell">−{money(label.discount, d)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>

      <div className="vat-row">
        {data.showHtVat ? (
          <span>
            T.HT: {money(label.totalHt, d)} | TVA: {money(label.vatRate, 0)}%
          </span>
        ) : (
          <span />
        )}
        <span className="ttc">T. TTC: {money(label.totalTtc, d)}</span>
      </div>

      <div className="pay-bar">{payText}</div>

      <div className="open-row">
        Ouverture du colis : {label.packageOpen ? 'oui' : 'non'}
      </div>
      {label.remark?.trim() ? (
        <BiDi className="remark">Remarque : {label.remark.trim()}</BiDi>
      ) : null}

      <div className="footer">Document généré par After Lead</div>
    </article>
  )
}

const STYLES = `
  .erp-label-preview-inner {
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
      'Noto Sans Arabic', sans-serif;
    color: #000;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .erp-label-preview-inner .label {
    width: 100mm;
    height: 150mm;
    max-width: 100mm;
    max-height: 150mm;
    box-sizing: border-box;
    padding: 2mm;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
    display: flex;
    flex-direction: column;
    gap: 1mm;
  }
  .erp-label-preview-inner .label:last-child { page-break-after: auto; break-after: auto; }

  .top-codes {
    display: grid;
    grid-template-columns: 26mm minmax(0, 1fr);
    gap: 1.5mm;
    border: 1.2pt solid #000;
    padding: 1mm;
    align-items: center;
    flex-shrink: 0;
  }
  .qr-cell { width: 25mm; height: 25mm; overflow: hidden; }
  .qr-cell svg, .qr-cell .svg-wrap svg {
    width: 25mm !important; height: 25mm !important; display: block;
  }
  .qr-ph {
    width: 25mm; height: 25mm; border: 1pt solid #000;
    display: flex; align-items: center; justify-content: center; font-size: 8pt;
  }
  .bc-cell { text-align: center; min-width: 0; overflow: hidden; }
  .barcode-svg svg { width: 100%; max-width: 100%; height: 11mm; }
  .tracking-sm { font-size: 6.5pt; font-weight: 700; margin-top: 0.3mm; overflow-wrap: anywhere; }
  .cut-line { border-top: 1pt dashed #000; margin: 0.3mm 0; flex-shrink: 0; }

  .header-box {
    border: 1.2pt solid #000; padding: 1mm 1.2mm; flex-shrink: 0;
    min-width: 0;
  }
  .bon-title {
    font-weight: 700; font-size: 8.5pt; line-height: 1.15;
    overflow-wrap: break-word; word-break: normal;
  }
  .bon-meta {
    display: flex; justify-content: space-between; gap: 1.5mm;
    font-weight: 700; font-size: 6.5pt; margin-top: 0.4mm;
    min-width: 0;
  }
  .bon-meta .livreur {
    text-align: right; max-width: 48mm;
    overflow-wrap: break-word; word-break: normal;
  }

  .party-table, .lines-table {
    width: 100%;
    max-width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    flex-shrink: 0;
  }
  .party-table th, .party-table td,
  .lines-table th, .lines-table td {
    border: 1pt solid #000;
    padding: 0.8mm 1mm;
    vertical-align: top;
    overflow-wrap: break-word;
    word-break: normal;
  }
  .party-table th, .lines-table th {
    font-size: 6.5pt; font-weight: 700; text-align: center; background: #fff;
  }
  .party-table th { width: 50%; }
  .party-cell { font-size: 6pt; line-height: 1.2; }
  .party-name { font-weight: 700; font-size: 7pt; margin-bottom: 0.3mm; }
  .client-name { font-weight: 700; font-size: 9pt; line-height: 1.1; }
  .client-phone { font-weight: 700; font-size: 12pt; line-height: 1.05; margin: 0.4mm 0; }
  .addr-sm { font-size: 5.5pt; line-height: 1.2; }

  .lines-table col.col-qty { width: 12mm; }
  .lines-table col.col-des { width: auto; }
  .lines-table col.col-pu { width: 18mm; }
  .lines-table col.col-tot { width: 20mm; }
  .lines-table { font-size: 6pt; }
  .des-cell {
    text-align: left;
    overflow-wrap: break-word;
    word-break: normal;
    hyphens: none;
  }
  .num-cell {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .qty-black {
    background: #000 !important; color: #fff !important;
    font-weight: 700; font-size: 10pt; text-align: center;
  }
  .qty-black span { color: #fff !important; }
  .qty-plain {
    background: #fff !important; color: #000 !important;
    font-weight: 700; font-size: 8pt; text-align: center;
  }

  .vat-row {
    display: flex; justify-content: space-between; gap: 1.5mm;
    font-size: 6.5pt; font-weight: 700; border: 1pt solid #000;
    padding: 0.8mm 1.2mm; flex-shrink: 0; min-width: 0;
  }
  .ttc { font-size: 8pt; white-space: nowrap; flex-shrink: 0; }
  .pay-bar {
    background: #000 !important; color: #fff !important;
    font-weight: 700; font-size: 10pt; text-align: center;
    padding: 1.5mm 1mm; flex-shrink: 0;
  }
  .open-row { font-size: 7pt; font-weight: 700; flex-shrink: 0; }
  .remark {
    font-size: 8pt; font-weight: 700; line-height: 1.15;
    overflow-wrap: break-word; word-break: normal; flex-shrink: 0;
  }
  .footer {
    margin-top: auto; font-size: 5pt; text-align: center; color: #000;
    border-top: 0.5pt solid #000; padding-top: 0.5mm; flex-shrink: 0;
  }
  .svg-wrap { display: inline-block; line-height: 0; max-width: 100%; }
`

const LABEL_MM_W = 100
const LABEL_MM_H = 150
const TOLERANCE_PX = 1.5

/** Vérifie que le label rendu ≤ 100×150 mm (échelle CSS mm). */
export function assertLabelFitsMm(el: HTMLElement): { ok: boolean; wMm: number; hMm: number } {
  const rect = el.getBoundingClientRect()
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;width:100mm;height:150mm;visibility:hidden;pointer-events:none'
  document.body.appendChild(probe)
  const ref = probe.getBoundingClientRect()
  probe.remove()
  const pxPerMmW = ref.width / LABEL_MM_W
  const pxPerMmH = ref.height / LABEL_MM_H
  const wMm = pxPerMmW > 0 ? rect.width / pxPerMmW : 0
  const hMm = pxPerMmH > 0 ? rect.height / pxPerMmH : 0
  const ok =
    rect.width <= ref.width + TOLERANCE_PX && rect.height <= ref.height + TOLERANCE_PX
  return { ok, wMm: Math.round(wMm * 10) / 10, hMm: Math.round(hMm * 10) / 10 }
}

export function LabelPreviewCard({ data }: { data: PrintLabelsPayload }) {
  const label = data.labels[0]
  const wrapRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<{ ok: boolean; wMm: number; hMm: number } | null>(null)

  useEffect(() => {
    const el = wrapRef.current?.querySelector('.label') as HTMLElement | null
    if (!el) return
    const id = window.requestAnimationFrame(() => {
      setFit(assertLabelFitsMm(el))
    })
    return () => window.cancelAnimationFrame(id)
  }, [data])

  if (!label) return null
  return (
    <div className="erp-label-preview-shell">
      <style>{`
        .erp-label-preview-shell {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }
        .erp-label-preview-frame {
          width: 100mm;
          height: 150mm;
          box-sizing: border-box;
          border: 1px solid #000;
          background: #fff;
          overflow: visible;
          flex-shrink: 0;
        }
        .erp-label-preview-inner {
          width: 100mm;
          height: 150mm;
          box-sizing: border-box;
          overflow: visible;
        }
        .erp-label-preview-inner .label {
          page-break-after: auto !important;
          overflow: visible !important;
          max-height: none !important;
          height: auto !important;
          min-height: 150mm;
        }
        ${STYLES}
      `}</style>
      <div className="erp-label-preview-frame">
        <div className="erp-label-preview-inner" ref={wrapRef}>
          <LabelCard label={label} data={data} />
        </div>
      </div>
      {fit ? (
        <p
          className={`text-[12px] ${fit.ok ? 'text-emerald-700' : 'text-red-600'}`}
          data-label-fit={fit.ok ? 'ok' : 'overflow'}
        >
          {fit.ok
            ? `OK — ${fit.wMm}×${fit.hMm} mm ≤ 100×150`
            : `Dépassement — ${fit.wMm}×${fit.hMm} mm (max 100×150)`}
        </p>
      ) : null}
    </div>
  )
}

