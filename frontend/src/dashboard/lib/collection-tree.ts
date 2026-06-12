import type { Collection } from '@/dashboard/data/types'

export type CollectionKind = 'main' | 'sub' | 'subsub'

export function getCollectionDepth(collections: Collection[], collectionId: string): number {
  const byId = new Map(collections.map((c) => [c.id, c]))
  let depth = 0
  let current = byId.get(collectionId)
  while (current?.parentId && depth < 4) {
    depth += 1
    current = byId.get(current.parentId)
  }
  return depth
}

export function inferCollectionKind(
  collections: Collection[],
  col: Pick<Collection, 'id' | 'parentId'> | null | undefined,
): CollectionKind {
  if (!col?.parentId) return 'main'
  const depth = getCollectionDepth(collections, col.id)
  return depth >= 2 ? 'subsub' : 'sub'
}

export type CollectionTreeNode = {
  col: Collection
  children: CollectionTreeNode[]
}

export function buildCollectionTree(collections: Collection[]): CollectionTreeNode[] {
  const byId = new Map(collections.map((c) => [c.id, c]))
  const childrenOf = new Map<string, Collection[]>()
  const roots: Collection[] = []

  for (const col of collections) {
    if (col.parentId && byId.has(col.parentId)) {
      const list = childrenOf.get(col.parentId) ?? []
      list.push(col)
      childrenOf.set(col.parentId, list)
    } else if (!col.parentId) {
      roots.push(col)
    } else {
      roots.push(col)
    }
  }

  const toNode = (col: Collection): CollectionTreeNode => ({
    col,
    children: (childrenOf.get(col.id) ?? [])
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'))
      .map(toNode),
  })

  return roots.sort((a, b) => a.title.localeCompare(b.title, 'fr')).map(toNode)
}

export function filterCollectionTree(
  nodes: CollectionTreeNode[],
  query: string,
): CollectionTreeNode[] {
  const q = query.trim().toLowerCase()
  if (!q) return nodes
  const matches = (title: string) => title.toLowerCase().includes(q)

  return nodes.flatMap((node) => {
    const children = filterCollectionTree(node.children, query)
    if (matches(node.col.title) || children.length > 0) {
      return [{ ...node, children }]
    }
    return []
  })
}

export function flattenCollectionTree(
  nodes: CollectionTreeNode[],
  depth = 0,
): Array<{ col: Collection; depth: number }> {
  const rows: Array<{ col: Collection; depth: number }> = []
  for (const node of nodes) {
    rows.push({ col: node.col, depth })
    rows.push(...flattenCollectionTree(node.children, depth + 1))
  }
  return rows
}

export function collectionBreadcrumb(collections: Collection[], collectionId: string): string {
  const byId = new Map(collections.map((c) => [c.id, c]))
  const parts: string[] = []
  let current = byId.get(collectionId)
  while (current) {
    parts.unshift(current.title)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return parts.join(' › ')
}

export function parentOptionsForKind(
  collections: Collection[],
  kind: CollectionKind,
  excludeId?: string,
): Collection[] {
  if (kind === 'main') return []
  if (kind === 'sub') {
    return collections.filter((c) => !c.parentId && c.id !== excludeId)
  }
  return collections.filter((c) => {
    if (c.id === excludeId) return false
    if (!c.parentId) return false
    const parent = collections.find((p) => p.id === c.parentId)
    return parent != null && !parent.parentId
  })
}

export function inferKindFromParent(
  collections: Collection[],
  parentId: string,
): CollectionKind {
  const parent = collections.find((c) => c.id === parentId)
  if (!parent) return 'sub'
  return parent.parentId ? 'subsub' : 'sub'
}

export function kindLabel(kind: CollectionKind): string {
  switch (kind) {
    case 'main':
      return 'Catégorie'
    case 'sub':
      return 'Sous-catégorie'
    case 'subsub':
      return 'Gamme'
  }
}

/** Fil d’Ariane court pour les libellés de niveau (ex. aide, placeholders). */
export function kindHierarchyHint(): string {
  return 'catégorie → sous-catégorie → gamme'
}

/** Décompose un id de catégorie en sélections pour les listes déroulantes en cascade. */
export function resolveCategoryPickerPath(
  collections: Collection[],
  categoryId: string,
): { rootId: string; subId: string; gammeId: string } {
  if (!categoryId) return { rootId: '', subId: '', gammeId: '' }
  const depth = getCollectionDepth(collections, categoryId)
  const byId = new Map(collections.map((c) => [c.id, c]))
  const col = byId.get(categoryId)
  if (!col) return { rootId: '', subId: '', gammeId: '' }

  if (depth === 0) return { rootId: categoryId, subId: '', gammeId: '' }
  if (depth === 1) {
    return { rootId: col.parentId ?? '', subId: categoryId, gammeId: '' }
  }
  const sub = col.parentId ? byId.get(col.parentId) : undefined
  return {
    rootId: sub?.parentId ?? '',
    subId: col.parentId ?? '',
    gammeId: categoryId,
  }
}

export function sortCollectionTree(
  nodes: CollectionTreeNode[],
  sort: 'title' | 'updated',
): CollectionTreeNode[] {
  const cmp = (a: CollectionTreeNode, b: CollectionTreeNode) => {
    if (sort === 'title') return a.col.title.localeCompare(b.col.title, 'fr')
    return new Date(b.col.updatedAt).getTime() - new Date(a.col.updatedAt).getTime()
  }
  return [...nodes].sort(cmp).map((node) => ({
    ...node,
    children: sortCollectionTree(node.children, sort),
  }))
}
