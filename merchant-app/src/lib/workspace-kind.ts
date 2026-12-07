/** Workspaces that are not a real client (demo / test / sandbox), recognised by name or slug. */
const TEST_WORKSPACE = /(?:^|[^a-z0-9])(?:test|tests|demo|sandbox|staging)(?:[^a-z0-9]|$)/i

export function isTestWorkspace(w: { name: string; slug: string }): boolean {
  return TEST_WORKSPACE.test(w.slug) || TEST_WORKSPACE.test(w.name)
}

/** Name without a trailing « (test) » / « - demo » marker, for rows that already carry the « test » tag. */
export function stripTestSuffix(name: string): string {
  const stripped = name.replace(/\s*(?:\(\s*(?:test|demo|sandbox|staging)\s*\)|[-–—]\s*(?:test|demo|sandbox|staging))\s*$/i, '').trim()
  return stripped || name
}
