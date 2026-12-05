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
 onPaste={(e) => {
 if (disabled) return
 const text = e.clipboardData.getData("text")
 if (text && /^https?:\/\//i.test(text.trim())) {
 e.preventDefault()
 applyUrl(text)
 }
 }}
 className={cn(
 "relative flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed border-default bg-surface-secondary/50 px-3.5 py-3.5 transition-colors border-default dark:bg-transparent",
 dragOver && "border-default bg-fill border-default bg-surface/5",
 disabled && "pointer-events-none opacity-50",
 (error || localError) && "border-tone-critical border-tone-critical/50",
 )}
 >
 {preview ? (
 <img
 src={preview}
 alt=""
 className="size-11 shrink-0 rounded-[10px] object-cover bg-fill-hover bg-fill-active"
 />
 ) : (
 <div className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-fill text-ink-secondary bg-fill-active text-ink-disabled">
 <ImageIcon className="size-[18px]" strokeWidth={1.75} />
 </div>
 )}
 <div className="min-w-0 flex-1">
 <div className="text-heading-md text-ink text-ink">
 {title}
 <span className="font-normal text-ink-secondary text-ink-secondary"> · {pasteUrlLabel}</span>
 </div>
 <div className="mt-0.5 text-label-sm text-ink-secondary text-ink-secondary">{hint}</div>
 </div>
 {value ? (
 <button
 type="button"
 className="grid size-7 place-items-center rounded-lg text-ink-disabled hover:bg-surface-hover/80 hover:text-ink hover:bg-surface/10"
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
 {error || localError ? (
 <p className="text-body-sm text-tone-critical-fg">{error || localError}</p>
 ) : null}
 </div>
 )
}

export { Dropzone }
