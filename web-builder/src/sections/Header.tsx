import type { MouseEvent } from 'react'
import { Menu } from 'lucide-react'

import { BuilderImage } from '@/components/BuilderImage'
import { StoreText } from '@/components/StoreText'
import { useStoreNav } from '@/context/StoreNavContext'
import { resolveCartIcon } from '@/lib/header-icons'
import { buildSectionShell } from '@/lib/appearance-style'
import { buildHeaderStyle } from '@/lib/header-style'
import {
  parseHeaderNavItems,
  resolveNavItemHref,
} from '@/lib/nav-link'
import { bool, num, str } from '@/lib/props'
import { isThemeToken } from '@/theme/resolve'
import type { SectionComponentProps } from '@/types'

function handleNavClick(
  e: MouseEvent<HTMLAnchorElement>,
  mode: SectionComponentProps['mode'],
  href: string,
) {
  if (mode === 'editor') {
    e.preventDefault()
    return
  }
  if (href.startsWith('#') && href.length > 1 && !href.startsWith('#/')) {
    e.preventDefault()
    const id = href.slice(1)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

export function HeaderSection({ props, theme, mode }: SectionComponentProps) {
  const storeNav = useStoreNav()
  const storeName = str(props.storeName, 'Ma Boutique')
  const logoUrl = str(props.logoUrl).trim()
  const logoHeight = Math.min(56, Math.max(24, num(props.logoHeight, 36)))
  const showName = bool(props.showName ?? props.showStoreName, true)
  const sticky = bool(props.sticky, true)
  const showCart = bool(props.showCart, false)
  const CartIcon = resolveCartIcon(props.cartIcon)
  const layout = str(props.layout, 'logo-left-nav-right')
  const navItems = parseHeaderNavItems(props.navItems)
  const shell = buildSectionShell(props, theme)

  const hrefContext = {
    mode,
    navigationKind: storeNav.navigationKind,
    websiteId: storeNav.websiteId,
    pages: storeNav.pages,
    currentPageId: storeNav.currentPageId,
  }

  const bgToken = str(props.appearanceBackground, 'theme:surface')
  const useGlass = bgToken === 'theme:surface' || bgToken === 'theme:background'
  const hasActions = navItems.length > 0 || showCart
  const hasBrand = Boolean(logoUrl) || showName

  const brand = (
    <div className="flex min-w-0 items-center gap-2.5">
      {logoUrl ? (
        <div
          className="shrink-0"
          style={{ height: logoHeight, maxWidth: `${logoHeight * 3}px` }}
        >
          <BuilderImage
            src={logoUrl}
            alt={showName ? storeName : 'Logo'}
            mode={mode}
            className="h-full w-auto max-w-full object-contain object-left"
          />
        </div>
      ) : null}
      {showName ? (
        <StoreText
          fieldKey="storeName"
          props={props}
          theme={theme}
          className="store-heading truncate text-base font-semibold leading-none"
        >
          {storeName}
        </StoreText>
      ) : null}
    </div>
  )

  const navLinks = (
    <nav className="store-header-nav-links flex items-center gap-4">
      {navItems.map((item, index) => {
        const href = resolveNavItemHref(item, hrefContext)
        return (
          <a
            key={`${item.label}-${item.pageRef}-${index}`}
            href={href}
            className="store-header-link whitespace-nowrap text-sm font-medium opacity-90 transition-opacity hover:opacity-100"
            onClick={(e) => handleNavClick(e, mode, href)}
          >
            <StoreText fieldKey="navLabel" props={props} theme={theme}>
              {item.label}
            </StoreText>
          </a>
        )
      })}
    </nav>
  )

  const cartButton = showCart ? (
    <button
      type="button"
      className="store-header-cart flex size-9 items-center justify-center rounded-lg transition-opacity hover:opacity-80"
      style={{ color: 'inherit' }}
      aria-label="Panier"
    >
      <CartIcon className="size-5" strokeWidth={1.75} />
    </button>
  ) : null

  const actions = hasActions ? (
    <div className="store-header-actions flex shrink-0 items-center gap-2">
      {navItems.length > 0 ? (
        <>
          <div className="store-header-nav-desktop">{navLinks}</div>
          <button
            type="button"
            className="store-header-menu-btn flex size-9 items-center justify-center rounded-lg"
            style={{ color: 'inherit' }}
            aria-label="Menu"
          >
            <Menu className="size-5" strokeWidth={1.75} />
          </button>
        </>
      ) : null}
      {cartButton}
    </div>
  ) : null

  return (
    <header
      id={shell.id}
      className={`store-section store-header z-20 border-b backdrop-blur ${sticky ? 'sticky top-0' : ''}`}
      style={{
        ...buildHeaderStyle(props, theme),
        borderColor: 'var(--store-border)',
        ...(useGlass && isThemeToken(bgToken)
          ? {
              backgroundColor:
                'color-mix(in srgb, var(--store-surface) 95%, transparent)',
            }
          : {}),
      }}
    >
      <div
        className={`${shell.contentClassName} flex items-center`}
       
      >
        {layout === 'logo-center' ? (
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="min-w-0" />
            <div className="flex justify-center">{hasBrand ? brand : null}</div>
            <div className="flex justify-end">{actions}</div>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-4">
            {hasBrand ? brand : <span />}
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}
