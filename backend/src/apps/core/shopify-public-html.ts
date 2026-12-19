export function shopifyPublicErrorHtml(message: string, status: number, title?: string): string {
  const heading =
    title ||
    (status === 410
      ? 'Lien expiré'
      : status === 404
        ? 'Boutique non enregistrée'
        : status === 401
          ? 'HMAC invalide'
          : status === 409
            ? 'Installation indisponible'
            : 'Installation Shopify')
  const safe = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"/><title>${heading}</title>
<style>
body{font-family:ui-sans-serif,system-ui,sans-serif;background:#f7f7f7;color:#1a1a1a;margin:0;padding:48px 24px}
main{max-width:520px;margin:0 auto;background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:28px 24px}
h1{font-size:18px;margin:0 0 8px}p{font-size:14px;line-height:1.5;color:#525252;margin:0}
</style></head><body><main><h1>${heading}</h1><p>${safe}</p></main></body></html>`
}

export function isShopifyPublicBrowserPath(url: string | undefined): boolean {
  const path = (url ?? '').split('?')[0]
  return (
    path.includes('/apps/shopify/callback') ||
    path.includes('/apps/shopify/install') ||
    path.includes('/apps/shopify/start/')
  )
}
