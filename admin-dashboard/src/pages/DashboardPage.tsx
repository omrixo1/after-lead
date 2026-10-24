import { Building2, Sparkles, Shield, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { academyCard } from '@/lib/academy-ui'
import { useAdminOverview, usePlatformAiUsage } from '@/lib/queries'
import { cn, formatDate } from '@/lib/utils'

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string
  value: string
  hint: string
  icon: typeof Building2
}) {
  return (
    <Card className={cn(academyCard, 'gap-0 py-0')}>
      <CardHeader className="border-b border-border/60 pb-3 pt-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
        <CardAction>
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
            <Icon className="size-4 text-muted-foreground" aria-hidden />
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="pb-4 pt-3 text-xs text-muted-foreground">{hint}</CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const { token } = useAuth()
  const { data, isLoading, error } = useAdminOverview(token)
  const ai = usePlatformAiUsage(token)

  return (
    <div className="space-y-6">
      {error ? (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          {(error as Error).message}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Tenants"
          value={isLoading ? '…' : String(data?.tenantCount ?? 0)}
          hint="Espaces marchands actifs"
          icon={Building2}
        />
        <MetricCard
          label="Utilisateurs ERP"
          value={isLoading ? '…' : String(data?.userCount ?? 0)}
          hint="Comptes rattachés à un tenant"
          icon={Users}
        />
        <MetricCard
          label="Owners plateforme"
          value={isLoading ? '…' : String(data?.superAdminCount ?? 0)}
          hint="Admins console (hors liste ERP)"
          icon={Shield}
        />
        <MetricCard
          label="Messages IA (mois)"
          value={ai.isLoading ? '…' : String(ai.data?.totals.messages ?? 0)}
          hint="Assistant marchand — quota plan"
          icon={Sparkles}
        />
      </div>

      <Card className={cn(academyCard, 'gap-0 py-0')}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Usage IA par tenant</CardTitle>
          <CardDescription>
            Messages et tokens ce mois —{' '}
            <Link to="/ai" className="text-foreground underline-offset-2 hover:underline">
              configurer l’IA
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tenant</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Messages</TableHead>
                <TableHead>Tokens</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ai.isLoading ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : ai.data?.tenants.length ? (
                ai.data.tenants.map((row) => (
                  <TableRow key={row.tenantId}>
                    <TableCell>
                      <span className="block font-medium">{row.name}</span>
                      {row.slug ? (
                        <span className="text-xs text-muted-foreground">{row.slug}</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{row.plan}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {row.messages} / {row.messagesLimit}
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {row.tokens.toLocaleString('fr-FR')} /{' '}
                      {row.tokensLimit.toLocaleString('fr-FR')}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    Aucun usage IA ce mois.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className={cn(academyCard, 'gap-0 py-0')}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Comptes récents</CardTitle>
          <CardDescription>Derniers utilisateurs enregistrés</CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <Link to="/users">Voir tout</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Utilisateur</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Tenant</TableHead>
                <TableHead>Créé le</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : data?.recentUsers.length ? (
                data.recentUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <span className="block font-medium">{user.fullName?.trim() || user.email}</span>
                      {user.fullName ? (
                        <span className="text-xs text-muted-foreground">{user.email}</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {user.isSuperAdmin ? (
                        <Badge variant="secondary">Super admin</Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground">Utilisateur</span>
                      )}
                    </TableCell>
                    <TableCell>{user.tenant?.name ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(user.createdAt)}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    Aucun utilisateur.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
