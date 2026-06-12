import { useEffect, useRef, useState } from 'react'
import { FolderOpen, ImageIcon, Loader2, Search, X } from 'lucide-react'

import { BuilderImage } from '@/components/BuilderImage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  BUILDER_IMAGE_ACCEPT,
  BuilderImageUploadError,
  uploadBuilderImageFile,
} from '@/lib/image-upload'
import {
  fetchStockImagesEnabled,
  searchStockImages,
  type StockImagePhoto,
} from '@/lib/stock-images'
import { str } from '@/lib/props'
import type { FieldSchema } from '@/types'

export function ImageFieldControl({
  field,
  value,
  onValueChange,
}: {
  field: FieldSchema
  value: unknown
  onValueChange: (value: unknown) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const src = str(value)
  const accept = field.accept ?? BUILDER_IMAGE_ACCEPT

  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const [stockEnabled, setStockEnabled] = useState(false)
  const [stockQuery, setStockQuery] = useState('')
  const [stockLoading, setStockLoading] = useState(false)
  const [stockPhotos, setStockPhotos] = useState<StockImagePhoto[]>([])
  const [stockPage, setStockPage] = useState(1)
  const [stockHasMore, setStockHasMore] = useState(false)

  useEffect(() => {
    let cancelled = false
    void fetchStockImagesEnabled().then((enabled) => {
      if (!cancelled) setStockEnabled(enabled)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const pickFile = () => fileRef.current?.click()

  const handleFile = async (file: File | null) => {
    if (!file) return
    setError(null)
    setUploading(true)
    setUploadProgress(0)

    try {
      const result = await uploadBuilderImageFile(file, setUploadProgress)
      onValueChange(result.url)
    } catch (e) {
      const message =
        e instanceof BuilderImageUploadError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Échec du téléversement.'
      setError(message)
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const runStockSearch = async (page = 1) => {
    const q = stockQuery.trim()
    if (!q) return
    setStockLoading(true)
    setError(null)
    try {
      const res = await searchStockImages(q, page)
      if (!res.enabled) {
        setStockEnabled(false)
        return
      }
      setStockPhotos((prev) => (page === 1 ? res.photos : [...prev, ...res.photos]))
      setStockPage(res.page)
      setStockHasMore(res.hasMore)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recherche indisponible.')
    } finally {
      setStockLoading(false)
    }
  }

  const uploadTab = (
    <div className="space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept={accept}
        className="hidden"
        disabled={uploading}
        onChange={(e) => {
          void handleFile(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
      <div className="relative flex h-28 items-center justify-center overflow-hidden rounded-lg border border-dashed border-input bg-muted/40">
        {uploading ? (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <Loader2 className="size-6 animate-spin text-primary" />
            <span className="text-xs text-muted-foreground">
              Téléversement… {uploadProgress}%
            </span>
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : src ? (
          <>
            <BuilderImage
              src={src}
              alt=""
              mode="editor"
              className="max-h-full max-w-full object-contain p-2"
            />
            <div className="absolute top-1.5 right-1.5 flex gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={pickFile}
              >
                Changer
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="size-7"
                onClick={() => onValueChange('')}
                title="Supprimer"
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="flex flex-col items-center gap-2 px-4 py-3 text-center transition-colors hover:text-foreground"
            onClick={pickFile}
          >
            <FolderOpen className="size-6 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              JPEG, PNG ou WebP — max. 4 Mo
              <br />
              Stocké sur S3 (pas en base64)
            </span>
          </button>
        )}
      </div>
    </div>
  )

  const stockTab = (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setStockPhotos([])
          void runStockSearch(1)
        }}
      >
        <Input
          value={stockQuery}
          onChange={(e) => setStockQuery(e.target.value)}
          placeholder="Rechercher (ex. cosmétique, livraison…)"
          className="h-8 text-sm"
        />
        <Button type="submit" size="sm" className="h-8 shrink-0" disabled={stockLoading}>
          {stockLoading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        </Button>
      </form>
      {stockPhotos.length === 0 && !stockLoading ? (
        <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
          Photos gratuites via Pexels — recherchez un mot-clé.
        </p>
      ) : (
        <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto">
          {stockPhotos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              className={`relative aspect-[4/3] overflow-hidden rounded-md border-2 transition-colors ${
                src === photo.url ? 'border-primary' : 'border-transparent hover:border-primary/40'
              }`}
              title={`${photo.alt} — ${photo.photographer}`}
              onClick={() => onValueChange(photo.url)}
            >
              <img
                src={photo.thumbnailUrl}
                alt={photo.alt}
                className="size-full object-cover"
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}
      {stockHasMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={stockLoading}
          onClick={() => void runStockSearch(stockPage + 1)}
        >
          Charger plus
        </Button>
      ) : null}
      <p className="text-[10px] leading-snug text-muted-foreground">
        Images Pexels — URL CDN directe (non hébergée sur S3). Crédit : photographe Pexels.
      </p>
    </div>
  )

  return (
    <div className="space-y-2">
      {stockEnabled ? (
        <Tabs defaultValue="upload" className="w-full">
          <TabsList className="grid h-8 w-full grid-cols-2">
            <TabsTrigger value="upload" className="text-xs">
              Téléverser
            </TabsTrigger>
            <TabsTrigger value="library" className="text-xs gap-1">
              <ImageIcon className="size-3" />
              Bibliothèque
            </TabsTrigger>
          </TabsList>
          <TabsContent value="upload" className="mt-2">
            {uploadTab}
          </TabsContent>
          <TabsContent value="library" className="mt-2">
            {stockTab}
          </TabsContent>
        </Tabs>
      ) : (
        uploadTab
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
