let builderAccessToken: string | null = null

export function setBuilderAccessToken(token: string | null): void {
  builderAccessToken = token?.trim() || null
}

export function getBuilderAccessToken(): string | null {
  return builderAccessToken
}
