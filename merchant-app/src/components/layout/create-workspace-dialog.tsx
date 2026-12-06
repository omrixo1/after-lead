import { toast } from '@afterlead/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2 } from 'lucide-react'
import { useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { createWorkspace } from '@/lib/workspace-api'
import { applyWorkspaceSwitch } from '@/lib/workspace-switch'
import {
  abortWorkspaceSwitchOverlay,
  beginWorkspaceSwitchOverlay,
  isWorkspaceSwitchInFlight,
} from '@/lib/workspace-switch-state'

/** « Ajouter une boutique » — creates a workspace and switches into it (existing flow). */
export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  const { token, applySession } = useAuth()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<string | null>(null)

  const createMut = useMutation({
    mutationFn: () => createWorkspace(token!, { name: name.trim(), logo }),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res, applySession),
    onError: () => {
      abortWorkspaceSwitchOverlay()
      toast.error(t('workspace.createError'))
    },
  })

  const busy = isWorkspaceSwitchInFlight()

  function applyLogoFile(file: File) {
    if (file.size > 2_000_000) {
      toast.error(t('workspace.logoHint'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogo(reader.result)
    }
    reader.readAsDataURL(file)
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setName('')
          setLogo(null)
        }
      }}
    >
      <ModalContent size="sm">
        <ModalHeader
          icon={<Building2 className="size-4" strokeWidth={2} />}
          title={t('workspace.createTitle')}
          description={t('workspace.createDesc')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          <div>
            <ModalFieldLabel htmlFor="ws-name">{t('workspace.name')}</ModalFieldLabel>
            <Input
              id="ws-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('workspace.namePlaceholder')}
              autoFocus
            />
          </div>
          <div>
            <ModalFieldLabel optional optionalLabel={t('workspace.logoOptional')}>
              {t('workspace.logo')}
            </ModalFieldLabel>
            <Dropzone
              title={t('workspace.logoPick')}
              hint={t('workspace.logoHint')}
              maxBytes={2_000_000}
              value={logo ? { kind: 'url', url: logo } : null}
              onChange={(next) => {
                if (!next) {
                  setLogo(null)
                  return
                }
                if (next.kind === 'url') {
                  setLogo(next.url)
                  return
                }
                applyLogoFile(next.file)
              }}
            />
          </div>
        </ModalBody>
        <ModalFooter
          cancelLabel={t('workspace.createCancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={busy ? t('workspace.switching') : t('workspace.createSubmit')}
          confirmDisabled={busy || name.trim().length < 2}
          confirmLoading={busy}
          onConfirm={() => {
            beginWorkspaceSwitchOverlay({
              tenantId: 'creating',
              name: name.trim(),
              logo,
            })
            createMut.mutate()
          }}
        />
      </ModalContent>
    </Modal>
  )
}
