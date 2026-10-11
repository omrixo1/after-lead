import { useAuth } from '@/auth/AuthProvider'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { academyCard } from '@/lib/academy-ui'
import { useAdminOverview } from '@/lib/queries'
import { cn } from '@/lib/utils'

export function TenantsPage() {
  const { token } = useAuth()
  const { data, isLoading, error } = useAdminOverview(token)

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          {(error as Error).message}
        </p>
      ) : null}

      <Card className={cn(academyCard, 'gap-0 py-0')}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Tenants</CardTitle>
          <CardDescription>Espaces marchands enregistrés sur After Lead</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : data?.tenants.length ? (
                data.tenants.map((tenant) => (
                  <TableRow key={tenant.id}>
                    <TableCell className="font-medium">{tenant.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{tenant.slug}</TableCell>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">{tenant.id}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                    Aucun tenant trouvé.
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
