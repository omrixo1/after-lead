import {
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { CreateWebsiteModal } from '@/dashboard/components/CreateWebsiteModal'
import { SimpleModal } from '@/dashboard/components/SimpleModal'
import {
  deleteWebsite,
  duplicateWebsite,
  listWebsitesPage,
  updateWebsite,
  websitePreviewUrl,
} from '@/dashboard/data/websitesSource'
import { openBuilderWebsite } from '@/dashboard/lib/builder-bridge'
import type { Website } from '@/dashboard/data/types'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function isValidSubdomain(value: string) {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value)
}

export function WebsitesListPage() {
  const [websites, setWebsites] = useState<Website[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<Website | null>(null)
  const [name, setName] = useState('')
  const [subdomain, setSubdomain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [openingSiteId, setOpeningSiteId] = useState<string | null>(null)

  const handleOpenBuilder = async (siteId: string) => {
    setOpeningSiteId(siteId)
    setListError(null)
    try {
      await openBuilderWebsite(siteId)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Impossible d’ouvrir le builder.')
    } finally {
      setOpeningSiteId(null)
    }
  }

  const reload = useCallback(async () => {
    setLoading(true)
    setListError(null)
    try {
      const page = await listWebsitesPage({ limit: 50 })
      setWebsites(page.data)
      setNextCursor(page.nextCursor)
      setHasMore(page.hasMore)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadMore = useCallback(async () => {
    if (!hasMore || !nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await listWebsitesPage({ cursor: nextCursor, limit: 50 })
      setWebsites((prev) => [...prev, ...page.data])
      setNextCursor(page.nextCursor)
      setHasMore(page.hasMore)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Chargement impossible.')
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, nextCursor, loadingMore])

  useEffect(() => {
    void reload()
  }, [reload])

  const openCreate = () => {
    setCreateOpen(true)
  }

  const openRename = (site: Website) => {
    setRenameTarget(site)
    setName(site.name)
    setSubdomain(site.subdomain)
    setError(null)
    setRenameOpen(true)
  }

  const handleRenameSave = async () => {
    if (!renameTarget) return
    if (!name.trim()) {
      setError('Le nom est requis.')
      return
    }
    const sub = subdomain.trim().toLowerCase()
    if (!isValidSubdomain(sub)) {
      setError('Sous-domaine invalide (lettres minuscules, chiffres, tirets).')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await updateWebsite(renameTarget.id, { name: name.trim(), subdomain: sub })
      setRenameOpen(false)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (id: string) => {
    setListError(null)
    try {
      await duplicateWebsite(id)
      await reload()
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Duplication impossible.')
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Supprimer ce site et toutes ses pages ?')) return
    await deleteWebsite(id)
    await reload()
  }

  return (
    <div className="w-full space-y-4">
      <article className={cn(academyCard, 'overflow-hidden')}>
        <header className="flex flex-col gap-4 border-b border-[#E5E7EB]/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-border/60">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Websites</h1>
            <p className="text-sm text-muted-foreground">
              Gérez vos vitrines COD — chaque site possède ses propres pages et contenu builder.
            </p>
          </div>
          <Button
            type="button"
            className={cn('gap-2', academyPrimarySolidButtonClass)}
            onClick={openCreate}
          >
            <Plus className="size-4" aria-hidden />
            Nouveau site
          </Button>
        </header>

        <div className="p-5">
          {listError ? (
            <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {listError}
            </p>
          ) : null}
          {loading ? (
            <PageLogoLoader variant="inline" />
          ) : websites.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-14 text-center">
              <Globe className="size-10 text-[var(--brand-orange)]" aria-hidden />
              <p className="text-sm text-muted-foreground">Aucun site pour l&apos;instant.</p>
              <Button type="button" variant="outline" onClick={openCreate}>
                Créer un site
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nom</TableHead>
                    <TableHead>Sous-domaine</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Modifié le</TableHead>
                    <TableHead className="w-28" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {websites.map((site) => (
                    <TableRow key={site.id}>
                      <TableCell className="font-medium">{site.name}</TableCell>
                      <TableCell>
                        <a
                          href={websitePreviewUrl(site.subdomain)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-[var(--brand-orange)] hover:underline"
                        >
                          {site.subdomain}.afterlead.tn
                          <ExternalLink className="size-3 opacity-70" aria-hidden />
                        </a>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                            site.status === 'published'
                              ? 'bg-emerald-500/10 text-emerald-700'
                              : 'bg-amber-500/10 text-amber-800',
                          )}
                        >
                          {site.status === 'published' ? 'Publié' : 'Brouillon'}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(site.updatedAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={openingSiteId === site.id}
                            onClick={() => void handleOpenBuilder(site.id)}
                          >
                            {openingSiteId === site.id ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden />
                            ) : null}
                            Edit
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-8">
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openRename(site)}>
                                <Pencil className="size-4" />
                                Renommer
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => void handleDuplicate(site.id)}>
                                <Copy className="size-4" />
                                Dupliquer
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => void handleDelete(site.id)}
                              >
                                <Trash2 className="size-4" />
                                Supprimer
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {!loading && hasMore ? (
            <div className="mt-4 flex justify-center">
              <Button
                type="button"
                variant="outline"
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {loadingMore ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Charger plus
              </Button>
            </div>
          ) : null}
        </div>
      </article>

      <CreateWebsiteModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={reload}
      />

      <SimpleModal
        open={renameOpen}
        title="Renommer le site"
        onClose={() => setRenameOpen(false)}
      >
        <div className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Nom</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Sous-domaine</span>
            <Input
              value={subdomain}
              onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
              placeholder="ma-boutique"
            />
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRenameOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={saving}
              className={academyPrimarySolidButtonClass}
              onClick={() => void handleRenameSave()}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </div>
        </div>
      </SimpleModal>
    </div>
  )
}
