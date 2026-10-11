import type { LucideIcon } from 'lucide-react'
import {
  BarChart3,
  Boxes,
  Megaphone,
  ShoppingCart,
  Truck,
} from 'lucide-react'

export type AskAiSuggestion = {
  icon: LucideIcon
  label: string
  prompt: string
}

export const ASK_AI_SUGGESTIONS: AskAiSuggestion[] = [
  {
    icon: ShoppingCart,
    label: 'Commandes COD',
    prompt: 'Quelles commandes COD sont en attente de confirmation aujourd’hui ?',
  },
  {
    icon: Boxes,
    label: 'Stock critique',
    prompt: 'Résume les niveaux de stock critiques par canal de vente.',
  },
  {
    icon: Megaphone,
    label: 'Meta Ads',
    prompt: 'Explique la performance Meta Ads des 7 derniers jours (ROAS, dépenses).',
  },
  {
    icon: BarChart3,
    label: 'Finance',
    prompt: 'Donne un aperçu du chiffre d’affaires et de la marge ce mois-ci.',
  },
  {
    icon: Truck,
    label: 'Fournisseurs',
    prompt: 'Liste les fournisseurs avec des commandes ou livraisons en retard.',
  },
]
