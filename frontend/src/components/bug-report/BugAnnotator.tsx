import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Tool = 'pen' | 'rect' | 'blur'

type Props = {
  imageUrl: string
  onCancel: () => void
  onSave: (blob: Blob) => void
}

export function BugAnnotator({ imageUrl, onCancel, onSave }: Props) {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const [tool, setTool] = useState<Tool>('pen')
  const drawing = useRef(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const canvas = canvasRef.current
      const overlay = overlayRef.current
      if (!canvas || !overlay) return
      const maxW = Math.min(900, img.width)
      const scale = maxW / img.width
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      overlay.width = canvas.width
      overlay.height = canvas.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      setReady(true)
    }
    img.src = imageUrl
  }, [imageUrl])

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true
    start.current = pos(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pen') {
      const ctx = overlayRef.current?.getContext('2d')
      if (!ctx || !start.current) return
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(start.current.x, start.current.y)
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !start.current) return
    const p = pos(e)
    const overlay = overlayRef.current
    const ctx = overlay?.getContext('2d')
    if (!ctx || !overlay) return
    if (tool === 'pen') {
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
      return
    }
    // Preview rect/blur by clearing overlay strokes except committed — keep simple: draw preview on temp
    ctx.clearRect(0, 0, overlay.width, overlay.height)
    const x = Math.min(start.current.x, p.x)
    const y = Math.min(start.current.y, p.y)
    const w = Math.abs(p.x - start.current.x)
    const h = Math.abs(p.y - start.current.y)
    if (tool === 'rect') {
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 2
      ctx.strokeRect(x, y, w, h)
    } else {
      ctx.fillStyle = 'rgba(120,120,120,0.55)'
      ctx.fillRect(x, y, w, h)
    }
  }

  const commitShape = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !start.current) return
    const p = pos(e)
    const base = canvasRef.current
    const overlay = overlayRef.current
    const bctx = base?.getContext('2d')
    const octx = overlay?.getContext('2d')
    if (!base || !overlay || !bctx || !octx) return

    if (tool === 'pen') {
      bctx.drawImage(overlay, 0, 0)
      octx.clearRect(0, 0, overlay.width, overlay.height)
    } else {
      const x = Math.min(start.current.x, p.x)
      const y = Math.min(start.current.y, p.y)
      const w = Math.abs(p.x - start.current.x)
      const h = Math.abs(p.y - start.current.y)
      if (tool === 'rect') {
        bctx.strokeStyle = '#ef4444'
        bctx.lineWidth = 2
        bctx.strokeRect(x, y, w, h)
      } else if (w > 2 && h > 2) {
        const sample = bctx.getImageData(x, y, w, h)
        const step = 8
        for (let yy = 0; yy < h; yy += step) {
          for (let xx = 0; xx < w; xx += step) {
            const i = (yy * w + xx) * 4
            const r = sample.data[i]
            const g = sample.data[i + 1]
            const b = sample.data[i + 2]
            bctx.fillStyle = `rgb(${r},${g},${b})`
            bctx.fillRect(x + xx, y + yy, step, step)
          }
        }
      }
      octx.clearRect(0, 0, overlay.width, overlay.height)
    }
    drawing.current = false
    start.current = null
  }

  const save = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (blob) onSave(blob)
    }, 'image/png')
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['pen', t('bugReport.annotate.pen')],
            ['rect', t('bugReport.annotate.rect')],
            ['blur', t('bugReport.annotate.blur')],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={tool === id ? 'default' : 'outline'}
            onClick={() => setTool(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className={cn('relative overflow-auto rounded-md border border-neutral-200 dark:border-neutral-700', !ready && 'min-h-[200px]')}>
        <canvas ref={canvasRef} className="block max-w-full" />
        <canvas
          ref={overlayRef}
          className="absolute inset-0 h-full w-full cursor-crosshair"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={commitShape}
          onPointerCancel={() => {
            drawing.current = false
            start.current = null
          }}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('bugReport.cancel')}
        </Button>
        <Button type="button" onClick={save} disabled={!ready}>
          {t('bugReport.annotate.save')}
        </Button>
      </div>
    </div>
  )
}
