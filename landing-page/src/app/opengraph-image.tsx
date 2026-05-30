import { ImageResponse } from 'next/og'

export const runtime = 'edge'
export const alt = 'After Lead — ERP e-commerce COD'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          background: '#ffffff',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            color: '#fc5a31',
            marginBottom: 24,
          }}
        >
          After Lead
        </div>
        <div
          style={{
            fontSize: 32,
            color: '#0f0e0d',
            textAlign: 'center',
            maxWidth: 800,
          }}
        >
          La plateforme ERP e-commerce COD pour le MENA
        </div>
      </div>
    ),
    { ...size },
  )
}
