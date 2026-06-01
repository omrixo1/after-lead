import {
  Building2,
  Calendar,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Pencil,
  Shield,
  User,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import type { PlatformUser } from '@/lib/auth'
import { cn, formatDate } from '@/lib/utils'

type UserEditSheetProps = {
  user: PlatformUser | null
  open: boolean
  onOpenChange: (open: boolean) => void
  saving: boolean
  error?: string | null
  onSave: (body: {
    email: string
    fullName: string
    isSuperAdmin: boolean
    password?: string
  }) => void
}

function initialsFromUser(user: PlatformUser | null): string {
  if (!user) return '—'
  if (user.fullName?.trim()) {
    const parts = user.fullName.trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  return user.email.slice(0, 2).toUpperCase()
}

function FieldLabel({
  htmlFor,
  icon: Icon,
  children,
}: {
  htmlFor: string
  icon: typeof Mail
  children: React.ReactNode
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
    >
      <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden />
      {children}
    </label>
  )
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn(academyCard, 'gap-0 overflow-hidden py-0')}>
      <div className="border-b border-border/60 px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="space-y-4 px-4 py-4">{children}</div>
    </section>
  )
}

export function UserEditSheet({
  user,
  open,
  onOpenChange,
  saving,
  error,
  onSave,
}: UserEditSheetProps) {
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    if (!user || !open) return
    setEmail(user.email)
    setFullName(user.fullName ?? '')
    setIsSuperAdmin(user.isSuperAdmin)
    setPassword('')
    setShowPassword(false)
  }, [user, open])

  const isDirty = useMemo(() => {
    if (!user) return false
    return (
      email.trim() !== user.email ||
      fullName.trim() !== (user.fullName ?? '') ||
      isSuperAdmin !== user.isSuperAdmin ||
      password.trim().length > 0
    )
  }, [user, email, fullName, isSuperAdmin, password])

  const passwordTooShort = password.trim().length > 0 && password.trim().length < 8
  const canSave = Boolean(email.trim()) && !passwordTooShort && isDirty && !saving

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border/70 px-6 py-5 text-left">
          <div className="flex items-start gap-4 pr-8">
            <Avatar className="size-11 border border-border">
              <AvatarFallback className="bg-muted text-sm font-semibold">
                {initialsFromUser(user)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <SheetTitle className="flex items-center gap-2 text-base">
                <Pencil className="size-4 text-[var(--brand-orange)]" aria-hidden />
                Modifier l’utilisateur
              </SheetTitle>
              <SheetDescription className="mt-1 truncate">
                {user?.fullName?.trim() || user?.email}
              </SheetDescription>
              {user?.tenant ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="gap-1 font-normal">
                    <Building2 className="size-3" aria-hidden />
                    {user.tenant.name}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {user.tenant.slug}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-5 px-6 py-5">
            {user ? (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-xs">
                <div>
                  <p className="font-medium text-muted-foreground">Créé le</p>
                  <p className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                    <Calendar className="size-3.5 shrink-0 opacity-60" aria-hidden />
                    {formatDate(user.createdAt)}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Dernière connexion</p>
                  <p className="mt-1 font-medium text-foreground">
                    {user.lastLoginAt ? formatDate(user.lastLoginAt) : '—'}
                  </p>
                </div>
                <div className="col-span-2 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
                  <Badge
                    variant="outline"
                    className={cn(
                      'font-normal',
                      user.activeSessionCount > 0
                        ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                        : 'text-muted-foreground',
                    )}
                  >
                    {user.activeSessionCount > 0
                      ? `Session active · ${user.activeSessionCount}`
                      : 'Hors ligne'}
                  </Badge>
                  {user.isSuperAdmin ? (
                    <Badge className="border-0 bg-[#1F2937] text-[11px] text-primary-foreground dark:bg-primary">
                      Super admin
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="font-normal">
                      Utilisateur ERP
                    </Badge>
                  )}
                </div>
              </div>
            ) : null}

            {error ? (
              <p
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            <SectionCard title="Profil" description="Identité et coordonnées du compte">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="edit-user-email" icon={Mail}>
                  Adresse e-mail
                </FieldLabel>
                <Input
                  id="edit-user-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="off"
                  className="h-10"
                  placeholder="nom@entreprise.com"
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="edit-user-name" icon={User}>
                  Nom complet
                </FieldLabel>
                <Input
                  id="edit-user-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="off"
                  className="h-10"
                  placeholder="Prénom Nom"
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Accès & rôle"
              description="Droits d’administration sur le tenant ou la plateforme"
            >
              <button
                type="button"
                role="switch"
                aria-checked={isSuperAdmin}
                onClick={() => setIsSuperAdmin((v) => !v)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
                  isSuperAdmin
                    ? 'border-[#1F2937]/25 bg-[#1F2937]/[0.06] dark:border-primary/30 dark:bg-primary/10'
                    : 'border-border bg-muted/20 hover:bg-muted/40',
                )}
              >
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    isSuperAdmin
                      ? 'bg-[#1F2937] text-white dark:bg-primary'
                      : 'bg-background text-muted-foreground',
                  )}
                >
                  <Shield className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">Super administrateur</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Accès étendu à l’administration et aux paramètres sensibles
                  </span>
                </span>
                <span
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors',
                    isSuperAdmin ? 'bg-[#1F2937] dark:bg-primary' : 'bg-muted-foreground/25',
                  )}
                  aria-hidden
                >
                  <span
                    className={cn(
                      'absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform',
                      isSuperAdmin ? 'translate-x-[22px]' : 'translate-x-0.5',
                    )}
                  />
                </span>
              </button>
            </SectionCard>

            <SectionCard
              title="Sécurité"
              description="Laissez vide pour conserver le mot de passe actuel"
            >
              <div className="space-y-1.5">
                <FieldLabel htmlFor="edit-user-password" icon={Shield}>
                  Nouveau mot de passe
                </FieldLabel>
                <div className="relative">
                  <Input
                    id="edit-user-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 8 caractères"
                    autoComplete="new-password"
                    className="h-10 pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                  </Button>
                </div>
                {passwordTooShort ? (
                  <p className="text-xs text-destructive">Le mot de passe doit contenir au moins 8 caractères.</p>
                ) : password.trim() ? (
                  <p className="text-xs text-muted-foreground">
                    Le mot de passe sera mis à jour à l’enregistrement.
                  </p>
                ) : null}
              </div>
            </SectionCard>
          </div>
        </ScrollArea>

        <Separator />
        <SheetFooter className="flex-row justify-end gap-2 border-0 px-6 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="min-w-[100px]"
          >
            Annuler
          </Button>
          <Button
            type="button"
            className={cn(academyPrimarySolidButtonClass, 'min-w-[120px]', saving && 'pointer-events-none')}
            disabled={!canSave}
            onClick={() =>
              onSave({
                email: email.trim(),
                fullName: fullName.trim(),
                isSuperAdmin,
                password: password.trim() || undefined,
              })
            }
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Enregistrer
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
