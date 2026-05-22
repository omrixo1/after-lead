import { AlignLeft, Calendar, Coins, FileText, ImagePlus, Loader2, Tag } from 'lucide-react'
import type { RefObject } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const PURCHASE_FIELD_LABEL =
  'text-xs font-semibold uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground'

const PURCHASE_INPUT_ICON_WRAP =
  'pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#868C98] dark:text-muted-foreground'

const PURCHASE_INPUT_WITH_ICON =
  'h-11 rounded-xl border-[#E8EAED] bg-white pl-10 shadow-sm dark:border-border dark:bg-card'

const PURCHASE_TEXTAREA_CLASS = cn(
  'min-h-[88px] w-full resize-y rounded-xl border border-[#E8EAED] bg-white px-3 py-2.5 text-sm shadow-sm outline-none',
  'placeholder:text-[#868C98] focus-visible:border-[#1F2937]/30 focus-visible:ring-2 focus-visible:ring-[#1F2937]/10',
  'disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:bg-card dark:focus-visible:border-primary/40',
)

export type PurchaseExpenseFormFieldsProps = {
  modalId: string
  formMode: 'create' | 'edit'
  busy: boolean
  formError: string | null
  motive: string
  onMotiveChange: (value: string) => void
  description: string
  onDescriptionChange: (value: string) => void
  spentLocal: string
  onSpentLocalChange: (value: string) => void
  amount: string
  onAmountChange: (value: string) => void
  receiptFile: File | null
  onReceiptFileChange: (file: File | null) => void
  receiptInputRef: RefObject<HTMLInputElement | null>
  receiptThumbUrl: string | null
  onCancel: () => void
}

export function PurchaseExpenseFormFields({
  modalId,
  formMode,
  busy,
  formError,
  motive,
  onMotiveChange,
  description,
  onDescriptionChange,
  spentLocal,
  onSpentLocalChange,
  amount,
  onAmountChange,
  receiptFile,
  onReceiptFileChange,
  receiptInputRef,
  receiptThumbUrl,
  onCancel,
}: PurchaseExpenseFormFieldsProps) {
  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
        {formError ? (
          <p
            className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {formError}
          </p>
        ) : null}

        <div className="space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#868C98]">Détails</p>
          <div className="space-y-2">
            <label htmlFor={`${modalId}-m`} className={PURCHASE_FIELD_LABEL}>
              Motif
            </label>
            <div className="relative">
              <Tag className={PURCHASE_INPUT_ICON_WRAP} aria-hidden />
              <Input
                id={`${modalId}-m`}
                value={motive}
                onChange={(e) => onMotiveChange(e.target.value)}
                disabled={busy}
                className={PURCHASE_INPUT_WITH_ICON}
                placeholder="Ex. Essence, fournitures…"
                required
                maxLength={200}
              />
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor={`${modalId}-d`} className={PURCHASE_FIELD_LABEL}>
              Description
              <span className="ml-1 font-normal normal-case tracking-normal text-[#868C98]">
                (optionnel)
              </span>
            </label>
            <div className="relative">
              <AlignLeft
                className="pointer-events-none absolute left-3 top-3 size-4 text-[#868C98] dark:text-muted-foreground"
                aria-hidden
              />
              <textarea
                id={`${modalId}-d`}
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                disabled={busy}
                rows={3}
                maxLength={4000}
                className={cn(PURCHASE_TEXTAREA_CLASS, 'pl-10')}
                placeholder="Contexte, lieu, fournisseur…"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#868C98]">
            Montant & date
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor={`${modalId}-t`} className={PURCHASE_FIELD_LABEL}>
                Date & heure
              </label>
              <div className="relative">
                <Calendar className={PURCHASE_INPUT_ICON_WRAP} aria-hidden />
                <Input
                  id={`${modalId}-t`}
                  type="datetime-local"
                  value={spentLocal}
                  onChange={(e) => onSpentLocalChange(e.target.value)}
                  disabled={busy}
                  className={cn(PURCHASE_INPUT_WITH_ICON, 'font-mono text-sm')}
                />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor={`${modalId}-a`} className={PURCHASE_FIELD_LABEL}>
                Montant TND
              </label>
              <div className="relative">
                <Coins className={PURCHASE_INPUT_ICON_WRAP} aria-hidden />
                <Input
                  id={`${modalId}-a`}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => onAmountChange(e.target.value)}
                  disabled={busy}
                  className={cn(PURCHASE_INPUT_WITH_ICON, 'pr-14 tabular-nums')}
                  placeholder="0.000"
                  required
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#868C98]">
                  TND
                </span>
              </div>
              <p className="text-[11px] text-[#868C98] dark:text-muted-foreground">Paiement en espèces</p>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#868C98]">
              Justificatif
            </p>
            {formMode === 'edit' ? (
              <span className="text-[11px] text-[#868C98] dark:text-muted-foreground">
                Laisser vide pour conserver le reçu actuel
              </span>
            ) : null}
          </div>
          <input
            ref={receiptInputRef}
            id={`${modalId}-r`}
            type="file"
            accept="image/*"
            disabled={busy}
            className="sr-only"
            onChange={(e) => onReceiptFileChange(e.target.files?.[0] ?? null)}
          />
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (!busy) receiptInputRef.current?.click()
              }
            }}
            onClick={() => !busy && receiptInputRef.current?.click()}
            className={cn(
              'group relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors',
              receiptFile
                ? 'border-emerald-300/90 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/20'
                : 'border-[#E8EAED] bg-[#FAFAFA]/80 hover:border-[#1F2937]/20 hover:bg-[#F5F6F8] dark:border-border dark:bg-muted/20 dark:hover:border-primary/30',
              busy && 'pointer-events-none opacity-60',
            )}
          >
            {receiptThumbUrl ? (
              <img
                src={receiptThumbUrl}
                alt=""
                className="mb-1 max-h-28 w-auto max-w-full rounded-lg object-contain shadow-sm"
              />
            ) : (
              <div
                className={cn(
                  'flex size-12 items-center justify-center rounded-full transition-colors',
                  receiptFile
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-white text-[#525866] shadow-sm group-hover:bg-[#1F2937]/5 dark:bg-card dark:text-muted-foreground',
                )}
              >
                {receiptFile ? (
                  <FileText className="size-5" aria-hidden />
                ) : (
                  <ImagePlus className="size-5" aria-hidden />
                )}
              </div>
            )}
            <div>
              <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                {receiptFile ? receiptFile.name : 'Ajouter une photo du reçu'}
              </p>
              <p className="mt-0.5 text-xs text-[#868C98] dark:text-muted-foreground">
                {receiptFile
                  ? `${(receiptFile.size / 1024).toFixed(0)} Ko — cliquer pour changer`
                  : 'JPG, PNG — cliquer pour parcourir'}
              </p>
            </div>
            {receiptFile ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-2 top-2 h-8 rounded-lg bg-white/90 px-2 text-xs shadow-sm dark:bg-card/90"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation()
                  onReceiptFileChange(null)
                  if (receiptInputRef.current) receiptInputRef.current.value = ''
                }}
              >
                Retirer
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t border-[#E8EAED] bg-[#FAFAFA]/90 px-5 py-4 dark:border-border dark:bg-muted/20">
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-xl px-4"
          onClick={onCancel}
          disabled={busy}
        >
          Annuler
        </Button>
        <Button
          type="submit"
          disabled={busy}
          className={cn('h-10 gap-2 rounded-xl px-5', academyPrimarySolidButtonClass)}
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {formMode === 'create' ? 'Enregistrer' : 'Mettre à jour'}
        </Button>
      </div>
    </>
  )
}
