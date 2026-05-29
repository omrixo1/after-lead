import { ImageResponse } from 'next/og'

export const runtime = 'edge'
export const alt = 'AfterLead — ERP e-commerce COD pour le MENA'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: 80,
          background: 'linear-gradient(145deg, #050505 0%, #111111 55%, #1a0f0c 100%)',
          color: '#f5f5f5',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            marginBottom: 32,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: '#fc5a31',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            A
          </div>
          <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.03em' }}>AfterLead</span>
        </div>
        <p
          style={{
            fontSize: 52,
            fontWeight: 600,
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            maxWidth: 900,
            margin: 0,
          }}
        >
          L&apos;infrastructure e-commerce conçue pour scaler.
        </p>
        <p style={{ fontSize: 26, color: '#9ca3af', marginTop: 28, maxWidth: 820, lineHeight: 1.45 }}>
          Confirmations COD · Livraisons · Analytics ROAS/FCR · Shopify & Meta
        </p>
      </div>
    ),
    { ...size },
  )
}
