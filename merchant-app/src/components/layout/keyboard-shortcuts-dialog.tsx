import { Keyboard } from 'lucide-react'

import { Modal, ModalBody, ModalContent, ModalHeader } from '@/components/ui/dialog'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  ACCOUNT_SWITCHER_SHORTCUT,
  SHORTCUT_ASK_AI,
  SHORTCUT_BUG,
  SHORTCUT_SCANNER,
  SHORTCUT_SEARCH,
  SIDEBAR_TOGGLE_SHORTCUT,
} from '@/lib/keyboard-shortcuts'

const SHORTCUT_ROWS: ReadonlyArray<{ label: MessageKey; keys: string }> = [
  { label: 'shortcuts.search', keys: SHORTCUT_SEARCH },
  { label: 'shortcuts.askAi', keys: SHORTCUT_ASK_AI },
  { label: 'shortcuts.sidebar', keys: SIDEBAR_TOGGLE_SHORTCUT },
  { label: 'shortcuts.stores', keys: ACCOUNT_SWITCHER_SHORTCUT },
  { label: 'shortcuts.scanner', keys: SHORTCUT_SCANNER },
  { label: 'shortcuts.bug', keys: SHORTCUT_BUG },
]

/** Global shell shortcuts, opened from the account menu. */
export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="sm">
        <ModalHeader
          icon={<Keyboard className="size-4" strokeWidth={2} />}
          title={t('shortcuts.title')}
          description={t('shortcuts.desc')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          <ul className="divide-y divide-surface-border">
            {SHORTCUT_ROWS.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-body-md">{t(row.label)}</span>
                <kbd dir="ltr" className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-sm font-medium text-neutral-700 dark:bg-white/10 dark:text-neutral-200">
                  {row.keys}
                </kbd>
              </li>
            ))}
          </ul>
        </ModalBody>
      </ModalContent>
    </Modal>
  )
}
