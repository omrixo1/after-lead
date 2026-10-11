import {
  Package,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Store,
  type LucideIcon,
} from 'lucide-react'

export type CartIconId =
  | 'shopping-cart'
  | 'shopping-bag'
  | 'shopping-basket'
  | 'package'
  | 'store'

export const CART_ICON_OPTIONS: {
  value: CartIconId
  label: string
  Icon: LucideIcon
}[] = [
  { value: 'shopping-bag', label: 'Sac', Icon: ShoppingBag },
  { value: 'shopping-cart', label: 'Panier', Icon: ShoppingCart },
  { value: 'shopping-basket', label: 'Corbeille', Icon: ShoppingBasket },
  { value: 'package', label: 'Colis', Icon: Package },
  { value: 'store', label: 'Boutique', Icon: Store },
]

const CART_ICONS: Record<CartIconId, LucideIcon> = {
  'shopping-cart': ShoppingCart,
  'shopping-bag': ShoppingBag,
  'shopping-basket': ShoppingBasket,
  package: Package,
  store: Store,
}

export function parseCartIcon(value: unknown): CartIconId {
  if (typeof value === 'string' && value in CART_ICONS) {
    return value as CartIconId
  }
  return 'shopping-bag'
}

export function resolveCartIcon(value: unknown): LucideIcon {
  return CART_ICONS[parseCartIcon(value)]
}
