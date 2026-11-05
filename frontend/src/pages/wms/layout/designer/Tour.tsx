import { useState } from 'react'

import { Button } from '@afterlead/ui'

const STEPS = [
  { title: 'Select', body: 'Press V or click Select. Click an element to select it; drag empty space for a marquee.' },
  { title: 'Move', body: 'Drag a rack to move it. Arrow keys nudge 0.1 m (Shift = 1 m). Magenta guides show snap distances.' },
  { title: 'Rotate', body: 'Use the rotate handle — snaps every 15°. Hold Shift for free rotation, or use Rotate 90° in the floating bar.' },
  { title: 'Vertex edit', body: 'Double-click a Storage area (or press Enter) to edit vertices. Edge midpoints show + to insert.' },
  { title: 'Publish', body: 'Save often (autosave is on). Preview codes, then Publish when the layout is ready.' },
]

const KEY = 'wms-designer-tour-v1'

export function shouldShowTour(): boolean {
  try {
    return localStorage.getItem(KEY) !== '1'
  } catch {
    return false
  }
}

export function markTourDone() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}

export function DesignerTour({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0)
  const current = STEPS[step]!
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-6 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-5 shadow-2xl">
        <p className="text-[11px] font-medium text-[var(--settings-nav-group)]">
          Tour · {step + 1}/{STEPS.length}
        </p>
        <p className="mt-1 text-[16px] font-semibold text-[var(--settings-title)]">{current.title}</p>
        <p className="mt-2 text-[13px] text-[var(--settings-body)]">{current.body}</p>
        <div className="mt-5 flex justify-between gap-2">
          <button
            type="button"
            className="text-[12px] text-[var(--settings-body)]"
            onClick={() => {
              markTourDone()
              onClose()
            }}
          >
            Skip
          </button>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={() => setStep(step + 1)}>
                Next
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => {
                  markTourDone()
                  onClose()
                }}
              >
                Start designing
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
