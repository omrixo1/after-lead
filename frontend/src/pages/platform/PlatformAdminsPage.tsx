import { useCallback, useEffect, useState } from 'react'

import { hasPlatformPermission, isSuperPlatformAdmin } from '@/auth/access'
import type { PlatformPermission } from '@/auth/types'
import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import {
  PLATFORM_PERMISSIONS,
  createPlatformInvitation,
  listPlatformAdmins,
  listPlatformInvitations,
  replacePlatformPermissions,
  revokePlatformInvitation,
  setPlatformAdminEnabled,
  type CreatedInvitation,
  type PlatformAdminRow,
  type PlatformInvitationRow,
} from '@/lib/platform-admin-api'

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Action impossible. Réessayez.'
}

function formatWhen(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleString('fr-FR')
}

export function PlatformAdminsPage() {
  const { token, user } = useAuth()
  const canManage = isSuperPlatformAdmin(user)
  const canRead = hasPlatformPermission(user, 'USERS_READ')
  const [admins, setAdmins] = useState<PlatformAdminRow[]>([])
  const [invitations, setInvitations] = useState<PlatformInvitationRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [created, setCreated] = useState<CreatedInvitation | null>(null)
  const [editing, setEditing] = useState<PlatformAdminRow | null>(null)

  const reload = useCallback(async () => {
    if (!token || !canRead) return
    const [adminRows, inviteRows] = await Promise.all([
      listPlatformAdmins(token),
      listPlatformInvitations(token),
    ])
    setAdmins(adminRows)
    setInvitations(inviteRows)
  }, [token, canRead])

  useEffect(() => {
    if (!token || !canRead) return
    let cancelled = false
    Promise.all([listPlatformAdmins(token), listPlatformInvitations(token)])
      .then(([adminRows, inviteRows]) => {
        if (cancelled) return
        setAdmins(adminRows)
        setInvitations(inviteRows)
        setError(null)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(errorMessage(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, canRead])

  if (!canRead) {
    return (
      <section className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-2xl font-semibold">Admins</h1>
        <p className="mt-2 text-sm text-muted-foreground">Vous n’avez pas le droit de consulter les admins.</p>
      </section>
    )
  }

  return (
    <section className="px-6 py-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admins</h1>
          <p className="mt-1 text-sm text-muted-foreground">Équipe After Lead. Les marchands ne sont pas listés ici.</p>
        </div>
        {canManage ? (
          <Button type="button" onClick={() => { setCreated(null); setInviteOpen(true) }}>
            Inviter un admin
          </Button>
        ) : null}
      </div>
      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      <Tabs defaultValue="admins">
        <TabsList>
          <TabsTrigger value="admins">Comptes</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
        </TabsList>
        <TabsContent value="admins" className="mt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Droits</TableHead>
                <TableHead>Dernière connexion</TableHead>
                {canManage ? <TableHead>Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 7 : 6}>Chargement…</TableCell>
                </TableRow>
              ) : (
                admins.map((admin) => (
                  <TableRow key={admin.id}>
                    <TableCell>{admin.fullName || '—'}</TableCell>
                    <TableCell>{admin.email}</TableCell>
                    <TableCell>{admin.platformRole === 'SUPER_ADMIN' ? 'Super admin' : 'Admin'}</TableCell>
                    <TableCell>
                      <Badge variant={admin.status === 'ACTIVE' ? 'secondary' : 'destructive'}>{admin.status}</Badge>
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal text-xs text-muted-foreground">
                      {admin.platformRole === 'SUPER_ADMIN' ? 'Tous' : admin.permissions.join(', ') || '—'}
                    </TableCell>
                    <TableCell>{formatWhen(admin.lastLoginAt)}</TableCell>
                    {canManage ? (
                      <TableCell>
                        {admin.platformRole === 'ADMIN' ? (
                          <div className="flex gap-2">
                            <Button type="button" variant="outline" onClick={() => setEditing(admin)}>
                              Droits
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                if (!token) return
                                const nextEnabled = admin.status !== 'ACTIVE'
                                const label = nextEnabled ? 'Réactiver' : 'Désactiver'
                                if (!window.confirm(`${label} ${admin.email} ?`)) return
                                void setPlatformAdminEnabled(token, admin.id, nextEnabled)
                                  .then(() => reload())
                                  .catch((err: unknown) => setError(errorMessage(err)))
                              }}
                            >
                              {admin.status === 'ACTIVE' ? 'Désactiver' : 'Réactiver'}
                            </Button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="invitations" className="mt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Expire</TableHead>
                <TableHead>État</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 5 : 4}>Aucune invitation en attente.</TableCell>
                </TableRow>
              ) : (
                invitations.map((invite) => (
                  <TableRow key={invite.id}>
                    <TableCell>{invite.fullName || '—'}</TableCell>
                    <TableCell>{invite.email}</TableCell>
                    <TableCell>{formatWhen(invite.expiresAt)}</TableCell>
                    <TableCell>{invite.expired ? 'Expirée' : 'En attente'}</TableCell>
                    {canManage ? (
                      <TableCell>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            if (!token) return
                            void revokePlatformInvitation(token, invite.id)
                              .then(() => reload())
                              .catch((err: unknown) => setError(errorMessage(err)))
                          }}
                        >
                          Révoquer
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        created={created}
        onCreate={async (body) => {
          if (!token) return
          const result = await createPlatformInvitation(token, body)
          setCreated(result)
          await reload()
        }}
      />
      <PermissionsDialog
        admin={editing}
        onClose={() => setEditing(null)}
        onSave={async (permissions) => {
          if (!token || !editing) return
          await replacePlatformPermissions(token, editing.id, permissions)
          setEditing(null)
          await reload()
        }}
      />
    </section>
  )
}

function InviteDialog({
  open,
  onOpenChange,
  created,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  created: CreatedInvitation | null
  onCreate: (body: { email: string; name: string; permissions: PlatformPermission[] }) => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [permissions, setPermissions] = useState<PlatformPermission[]>(['USERS_READ'])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-6">
        <DialogHeader>
          <DialogTitle>Inviter un admin</DialogTitle>
          <DialogDescription>Le lien est à usage unique et expire dans 72 heures.</DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm">
              {created.emailSent
                ? 'Email envoyé. Le lien reste copiable ci-dessous.'
                : 'Aucun envoi d’email configuré. Copiez le lien.'}
            </p>
            <Input readOnly value={created.inviteLink} />
            <Button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(created.inviteLink).then(() => setCopied(true))
              }}
            >
              {copied ? 'Copié' : 'Copier le lien'}
            </Button>
          </div>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              setPending(true)
              setError(null)
              void onCreate({ email, name, permissions })
                .catch((err) => setError(errorMessage(err)))
                .finally(() => setPending(false))
            }}
          >
            <Input placeholder="Nom" value={name} onChange={(event) => setName(event.target.value)} required />
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Droits</legend>
              {PLATFORM_PERMISSIONS.map((permission) => (
                <label key={permission.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={permissions.includes(permission.id)}
                    onChange={(event) => {
                      setPermissions((current) =>
                        event.target.checked
                          ? [...current, permission.id]
                          : current.filter((item) => item !== permission.id),
                      )
                    }}
                  />
                  {permission.label}
                </label>
              ))}
            </fieldset>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                Créer l’invitation
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function PermissionsDialog({
  admin,
  onClose,
  onSave,
}: {
  admin: PlatformAdminRow | null
  onClose: () => void
  onSave: (permissions: PlatformPermission[]) => Promise<void>
}) {
  return (
    <Dialog open={Boolean(admin)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-lg p-6">
        {admin ? <PermissionsForm key={admin.id} admin={admin} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function PermissionsForm({
  admin,
  onSave,
}: {
  admin: PlatformAdminRow
  onSave: (permissions: PlatformPermission[]) => Promise<void>
}) {
  const [permissions, setPermissions] = useState<PlatformPermission[]>(admin.permissions)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        setPending(true)
        setError(null)
        void onSave(permissions)
          .catch((err: unknown) => setError(errorMessage(err)))
          .finally(() => setPending(false))
      }}
    >
      <DialogHeader>
        <DialogTitle>Droits de {admin.email}</DialogTitle>
      </DialogHeader>
      {PLATFORM_PERMISSIONS.map((permission) => (
        <label key={permission.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={permissions.includes(permission.id)}
            onChange={(event) => {
              setPermissions((current) =>
                event.target.checked
                  ? [...current, permission.id]
                  : current.filter((item) => item !== permission.id),
              )
            }}
          />
          {permission.label}
        </label>
      ))}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          Enregistrer
        </Button>
      </DialogFooter>
    </form>
  )
}
