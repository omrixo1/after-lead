"use client"

import * as React from "react"
import { ImageIcon, XIcon } from "lucide-react"

import { cn } from "../cn"

export type DropzoneValue =
  | { kind: "file"; file: File; previewUrl: string }
  | { kind: "url"; url: string }

/**
 * Image / file dropzone: click, drag-drop, or paste a URL. No native file input chrome.
 */
function Dropzone({
  value,
  onChange,
  accept = "image/png,image/jpeg,image/webp,image/gif",
  maxBytes = 2 * 1024 * 1024,
  title = "Choisir une image",
  hint = "PNG ou JPG · 2 Mo max",
  pasteUrlLabel = "ou coller une URL",
  className,
  disabled,
  error,
}: {
  value?: DropzoneValue | null
  onChange: (next: DropzoneValue | null) => void
  accept?: string
  maxBytes?: number
  title?: string
  hint?: string
  pasteUrlLabel?: string
  className?: string
  disabled?: boolean
  error?: string | null
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = React.useState(false)
  const [urlDraft, setUrlDraft] = React.useState("")
  const [localError, setLocalError] = React.useState<string | null>(null)

  React.useEffect(() => {
    return () => {
      if (value?.kind === "file") URL.revokeObjectURL(value.previewUrl)
    }
  }, [value])

  function pickFile(file: File | undefined) {
    if (!file || disabled) return
    if (maxBytes > 0 && file.size > maxBytes) {
      setLocalError(`Fichier trop lourd (max ${Math.round(maxBytes / 1024 / 1024)} Mo)`)
      return
    }
    setLocalError(null)
    if (value?.kind === "file") URL.revokeObjectURL(value.previewUrl)
    onChange({ kind: "file", file, previewUrl: URL.createObjectURL(file) })
  }

  function applyUrl(raw: string) {
    const url = raw.trim()
    if (!url) return
    setLocalError(null)
    if (value?.kind === "file") URL.revokeObjectURL(value.previewUrl)
    onChange({ kind: "url", url })
    setUrlDraft("")
  }

  const preview =
    value?.kind === "file"
      ? value.previewUrl
      : value?.kind === "url"
        ? value.url
        : null

  return (
    <div className={cn("space-y-2", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onKeyDown={(e) => {
          if (disabled) return
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onClick={() => {
          if (!disabled) inputRef.current?.click()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          pickFile(e.dataTransfer.files?.[0])
        }}
        className={cn(
          "relative flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed border-neutral-300 bg-neutral-50/50 px-3.5 py-3.5 transition-colors dark:border-[#3f3f46] dark:bg-transparent",
          dragOver && "border-neutral-500 bg-neutral-100 dark:border-neutral-400 dark:bg-white/5",
          disabled && "pointer-events-none opacity-50",
          (error || localError) && "border-red-400 dark:border-red-500/50",
        )}
      >
        {preview ? (
          <img
            src={preview}
            alt=""
            className="size-11 shrink-0 rounded-[10px] object-cover bg-neutral-200 dark:bg-[#26262b]"
          />
        ) : (
          <div className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-neutral-100 text-neutral-500 dark:bg-[#26262b] dark:text-neutral-400">
            <ImageIcon className="size-[18px]" strokeWidth={1.75} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-neutral-900 dark:text-[#f4f4f5]">
            {title}
            <span className="font-normal text-neutral-500 dark:text-[#a1a1aa]"> · {pasteUrlLabel}</span>
          </div>
          <div className="mt-0.5 text-[12px] text-neutral-500 dark:text-[#71717a]">{hint}</div>
        </div>
        {value ? (
          <button
            type="button"
            className="grid size-7 place-items-center rounded-lg text-neutral-400 hover:bg-neutral-200/80 hover:text-neutral-700 dark:hover:bg-white/10"
            onClick={(e) => {
              e.stopPropagation()
              if (value.kind === "file") URL.revokeObjectURL(value.previewUrl)
              onChange(null)
            }}
            aria-label="Remove"
          >
            <XIcon className="size-3.5" />
          </button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
          tabIndex={-1}
          aria-hidden
          disabled={disabled}
          onChange={(e) => {
            pickFile(e.target.files?.[0])
            e.target.value = ""
          }}
        />
      </div>
      <div className="flex gap-2">
        <input
          type="url"
          value={urlDraft}
          disabled={disabled}
          placeholder="https://…"
          aria-label="URL"
          onChange={(e) => setUrlDraft(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text")
            if (text && /^https?:\/\//i.test(text.trim())) {
              e.preventDefault()
              applyUrl(text)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              applyUrl(urlDraft)
            }
          }}
          className="h-9 flex-1 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] outline-none focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/10 dark:border-[#2a2a30] dark:bg-[#111113] dark:focus:border-neutral-500"
        />
      </div>
      {error || localError ? (
        <p className="text-[12px] text-red-500">{error || localError}</p>
      ) : null}
    </div>
  )
}

export { Dropzone }
