export type EventColor = 'blue' | 'pink' | 'purple' | 'green' | 'orange' | 'yellow' | 'gray'

export type EventCategory = 'shared' | 'public' | 'archived'

export type CalendarEvent = {
  id: string
  title: string
  start: Date
  end: Date
  color: EventColor
  category: EventCategory
  showDot?: boolean
  allDay?: boolean
  notes?: string | null
}

export const CALENDAR_COLOR_OPTIONS: { id: EventColor; label: string }[] = [
  { id: 'blue', label: 'Bleu' },
  { id: 'pink', label: 'Rose' },
  { id: 'purple', label: 'Violet' },
  { id: 'green', label: 'Vert' },
  { id: 'orange', label: 'Orange' },
  { id: 'yellow', label: 'Jaune' },
  { id: 'gray', label: 'Gris' },
]

export const EVENT_COLOR_CLASS: Record<
  EventColor,
  { card: string; title: string; dot: string }
> = {
  blue: {
    card: 'bg-[#EFF6FF] border-[#BFDBFE]/90 hover:border-[#93C5FD]',
    title: 'text-[#1D4ED8]',
    dot: 'bg-[#3B82F6]',
  },
  pink: {
    card: 'bg-[#FDF2F8] border-[#FBCFE8]/90 hover:border-[#F9A8D4]',
    title: 'text-[#BE185D]',
    dot: 'bg-[#EC4899]',
  },
  purple: {
    card: 'bg-[#F5F3FF] border-[#DDD6FE]/90 hover:border-[#C4B5FD]',
    title: 'text-[#6D28D9]',
    dot: 'bg-[#8B5CF6]',
  },
  green: {
    card: 'bg-[#ECFDF5] border-[#A7F3D0]/90 hover:border-[#6EE7B7]',
    title: 'text-[#047857]',
    dot: 'bg-[#10B981]',
  },
  orange: {
    card: 'bg-[#FFF7ED] border-[#FED7AA]/90 hover:border-[#FDBA74]',
    title: 'text-[#C2410C]',
    dot: 'bg-[#F97316]',
  },
  yellow: {
    card: 'bg-[#FEFCE8] border-[#FEF08A]/90 hover:border-[#FDE047]',
    title: 'text-[#A16207]',
    dot: 'bg-[#EAB308]',
  },
  gray: {
    card: 'bg-[#F9FAFB] border-[#E5E7EB] hover:border-[#D1D5DB]',
    title: 'text-[#374151]',
    dot: 'bg-[#9CA3AF]',
  },
}
