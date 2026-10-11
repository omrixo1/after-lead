import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function SectionPlaceholderPage({ title }: { title?: string }) {
  return (
    <Card className="max-w-2xl rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
      <CardHeader>
        {title ? <CardTitle className="text-lg">{title}</CardTitle> : null}
        <CardDescription className="text-base text-muted-foreground">
          Coquille UI uniquement — aucune donnée ni API pour l’instant. Les écrans
          métier seront branchés ici.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Utilisez le menu latéral pour naviguer entre les modules.
      </CardContent>
    </Card>
  )
}
