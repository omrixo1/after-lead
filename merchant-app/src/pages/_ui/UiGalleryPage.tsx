import { useState, type ReactNode } from 'react'
import { Bell, Copy, Inbox, Plus, Save, Trash2 } from 'lucide-react'

import {
  AnimatedTabs,
  AsyncButton,
  Avatar,
  AvatarGroup,
  Button,
  ConfirmDialog,
  EmptyState,
  FieldError,
  IconButton,
  KpiCard,
  ORDER_STATUS_TONE,
  PageHeader,
  SegmentedControl,
  StatusBadge,
  toast,
  type StatusToneName,
} from '@afterlead/ui'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { Switch } from '@/components/ui/switch'

/**
 * Galerie interne du design system (/app/_ui) — réservée dev / OWNER.
 * Référence vivante : chaque composant universel, variantes et états.
 * Les libellés sont des démonstrations, pas des chaînes d’interface.
 */
const TXT = {
  title: 'Galerie UI — design system',
  subtitle: 'Composants universels @afterlead/ui : variantes, tailles, états.',
  buttons: 'Button — variantes',
  sizes: 'Button — tailles',
  states: 'Button — états',
  primary: 'Primaire',
  secondary: 'Secondaire',
  ghost: 'Fantôme',
  subtle: 'Teinté',
  destructive: 'Destructif',
  link: 'Lien',
  loading: 'Chargement…',
  disabledReason: 'Commande déjà expédiée',
  disabled: 'Désactivé (motif au survol)',
  tabs: 'Tabs & SegmentedControl',
  controls: 'Switch & Checkbox',
  badges: 'StatusBadge — carte des tons',
  kpi: 'KpiCard',
  avatars: 'Avatar & présences',
  empty: 'EmptyState',
  skeleton: 'Skeleton',
  dialog: 'ConfirmDialog',
  toast: 'Toast',
  openConfirm: 'Ouvrir la confirmation',
  confirmTitle: 'Supprimer cet élément ?',
  confirmBody: 'Action définitive — le bouton destructif est toujours en dernier.',
  confirm: 'Supprimer',
  cancel: 'Annuler',
  notify: 'Afficher un toast',
  ordersToday: 'Commandes du jour',
  revenue: 'Revenu (TND)',
  addTen: '+10 commandes',
  emptyTitle: 'Aucun élément pour l’instant',
  emptyBody: 'Créez le premier élément pour le voir apparaître ici.',
  emptyAction: 'Créer un élément',
  checked: 'Activé',
  option: 'Recevoir les notifications',
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-700 dark:bg-neutral-900">
      <h2 className="mb-4 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>
}

export function UiGalleryPage() {
  const [tab, setTab] = useState('a')
  const [seg, setSeg] = useState('list')
  const [on, setOn] = useState(true)
  const [checked, setChecked] = useState(true)
  const [orders, setOrders] = useState(128)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [fieldErr, setFieldErr] = useState<string | null>(null)
  const [badgeTone, setBadgeTone] = useState<StatusToneName>('green')

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
      <PageHeader title={TXT.title} subtitle={TXT.subtitle} />

      <div className="space-y-4">
        <Section title={TXT.buttons}>
          <Row>
            <Button variant="primary">
              <Save />
              {TXT.primary}
            </Button>
            <Button variant="secondary">{TXT.secondary}</Button>
            <Button variant="ghost">{TXT.ghost}</Button>
            <Button variant="subtle">{TXT.subtle}</Button>
            <Button variant="link">{TXT.link}</Button>
            <Button variant="destructive">
              <Trash2 />
              {TXT.destructive}
            </Button>
          </Row>
        </Section>

        <Section title={TXT.sizes}>
          <Row>
            <Button size="sm">{TXT.primary}</Button>
            <Button size="md">{TXT.primary}</Button>
            <Button size="lg">{TXT.primary}</Button>
            <Button size="xl">{TXT.primary}</Button>
            <IconButton icon={<Copy />} label={TXT.secondary} />
            <IconButton icon={<Bell />} label={TXT.toast} variant="secondary" size="icon-sm" />
          </Row>
        </Section>

        <Section title={TXT.states}>
          <Row>
            <Button loading>
              <Save />
              {TXT.loading}
            </Button>
            <Button disabled disabledReason={TXT.disabledReason}>
              {TXT.disabled}
            </Button>
            <Button variant="secondary" loading>
              {TXT.loading}
            </Button>
          </Row>
        </Section>

        <Section title={TXT.tabs}>
          <div className="space-y-3">
            <AnimatedTabs
              variant="underline"
              items={[
                { id: 'a', label: TXT.primary, count: 12 },
                { id: 'b', label: TXT.secondary, count: 3 },
                { id: 'c', label: TXT.ghost },
              ]}
              value={tab}
              onChange={setTab}
            />
            <SegmentedControl
              items={[
                { id: 'list', label: TXT.secondary },
                { id: 'grid', label: TXT.primary },
              ]}
              value={seg}
              onChange={setSeg}
            />
          </div>
        </Section>

        <Section title={TXT.controls}>
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-[13px]">
              <Switch checked={on} onCheckedChange={setOn} />
              {TXT.checked}
            </label>
            <label className="flex items-center gap-2 text-[13px]">
              <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
              {TXT.option}
            </label>
          </div>
        </Section>

        <Section title={TXT.badges}>
          <Row>
            {(Object.keys(ORDER_STATUS_TONE) as Array<keyof typeof ORDER_STATUS_TONE>).map(
              (status) => (
                <StatusBadge key={status} tone={ORDER_STATUS_TONE[status] as StatusToneName}>
                  {status}
                </StatusBadge>
              ),
            )}
          </Row>
        </Section>

        <Section title={TXT.kpi}>
          <div className="grid gap-2 sm:grid-cols-3">
            <KpiCard label={TXT.ordersToday} value={orders} />
            <KpiCard label={TXT.revenue} value="12 480" />
            <KpiCard label={TXT.emptyTitle} value={0} />
          </div>
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={() => setOrders((n) => n + 10)}>
              <Plus />
              {TXT.addTen}
            </Button>
          </div>
        </Section>

        <Section title={TXT.avatars}>
          <Row>
            <Avatar name="Dali Ben Ammar" presence="online" />
            <Avatar name="Sara Trabelsi" presence="pause" size="sm" />
            <Avatar name="Yassine Gharbi" presence="offline" size="lg" />
            <AvatarGroup
              people={[
                { name: 'Dali Ben Ammar', presence: 'online' },
                { name: 'Sara Trabelsi', presence: 'online' },
                { name: 'Yassine Gharbi', presence: 'pause' },
                { name: 'Mouna Ayadi' },
                { name: 'Karim Haddad' },
                { name: 'Lina Mansour' },
              ]}
            />
          </Row>
        </Section>

        <Section title={TXT.empty}>
          <EmptyState
            icon={Inbox}
            title={TXT.emptyTitle}
            description={TXT.emptyBody}
            action={
              <Button variant="primary">
                <Plus />
                {TXT.emptyAction}
              </Button>
            }
          />
        </Section>

        <Section title={TXT.skeleton}>
          <div className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <SkeletonText lines={3} />
            <Skeleton className="h-24 w-full" />
          </div>
        </Section>

        <Section title={TXT.dialog}>
          <Row>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              <Trash2 />
              {TXT.openConfirm}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                toast.success(TXT.toast)
                toast.info('Info stacked')
                toast.warning('Warning stacked')
              }}
            >
              <Bell />
              {TXT.notify}
            </Button>
            <AsyncButton
              variant="primary"
              onAction={async () => {
                const id = toast.loading('Publishing…')
                await new Promise((r) => setTimeout(r, 900))
                toast.update(id, { tone: 'success', message: 'Published ✓' })
              }}
            >
              <Save />
              Publish demo
            </AsyncButton>
          </Row>
          <div className="mt-4 max-w-sm">
            <FieldError error={fieldErr}>
              <input
                className="h-9 w-full rounded-lg border border-neutral-300 px-3 text-[13px]"
                placeholder="Email"
                aria-invalid={Boolean(fieldErr)}
                onChange={() => setFieldErr(null)}
              />
            </FieldError>
            <Button
              type="button"
              size="sm"
              className="mt-2"
              variant="secondary"
              onClick={() => setFieldErr('Invalid email address')}
            >
              Trigger field error
            </Button>
          </div>
          <div className="mt-4">
            <StatusBadge tone={badgeTone}>CONFIRMED</StatusBadge>
            <Button
              type="button"
              size="sm"
              className="ms-2"
              variant="ghost"
              onClick={() =>
                setBadgeTone((t) => (t === 'green' ? 'amber' : t === 'amber' ? 'red' : 'green'))
              }
            >
              Cycle status
            </Button>
          </div>
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title={TXT.confirmTitle}
            description={TXT.confirmBody}
            confirmLabel={TXT.confirm}
            cancelLabel={TXT.cancel}
            destructive
            onConfirm={() => setConfirmOpen(false)}
          />
        </Section>
      </div>
    </div>
  )
}
