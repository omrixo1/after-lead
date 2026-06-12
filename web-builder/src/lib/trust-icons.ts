import {
  Clock,
  CreditCard,
  Heart,
  Package,
  ShieldCheck,
  Star,
  Truck,
  type LucideIcon,
} from 'lucide-react'

const TRUST_ICONS: Record<string, LucideIcon> = {
  truck: Truck,
  shield: ShieldCheck,
  clock: Clock,
  star: Star,
  package: Package,
  heart: Heart,
  card: CreditCard,
}

export function resolveTrustIcon(name: string): LucideIcon {
  return TRUST_ICONS[name] ?? Star
}

export const TRUST_ICON_OPTIONS = [
  { label: 'Livraison', value: 'truck' },
  { label: 'Garantie', value: 'shield' },
  { label: 'Rapidité', value: 'clock' },
  { label: 'Qualité', value: 'star' },
  { label: 'Colis', value: 'package' },
  { label: 'Satisfaction', value: 'heart' },
  { label: 'Paiement', value: 'card' },
] as const
