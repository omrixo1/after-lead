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
  { card: string; title: string; dot: string; stripe: string }
> = {
  blue: {
    card: 'bg-[#E8F0FE] border-[#D2E3FC] hover:bg-[#D2E3FC]/80',
    title: 'text-[#1A73E8]',
    dot: 'bg-[#1A73E8]',
    stripe: 'border-l-[#1A73E8]',
  },
  pink: {
    card: 'bg-[#FCE8F3] border-[#FAD2E8] hover:bg-[#FAD2E8]/80',
    title: 'text-[#D01884]',
    dot: 'bg-[#D01884]',
    stripe: 'border-l-[#D01884]',
  },
  purple: {
    card: 'bg-[#F3E8FD] border-[#E9D2FD] hover:bg-[#E9D2FD]/80',
    title: 'text-[#9334E6]',
    dot: 'bg-[#9334E6]',
    stripe: 'border-l-[#9334E6]',
  },
  green: {
    card: 'bg-[#E6F4EA] border-[#CEEAD6] hover:bg-[#CEEAD6]/80',
    title: 'text-[#137333]',
    dot: 'bg-[#137333]',
    stripe: 'border-l-[#137333]',
  },
  orange: {
    card: 'bg-[#FEEFC3] border-[#FEEFC3] hover:bg-[#FEEFC3]/90',
    title: 'text-[#E37400]',
    dot: 'bg-[#E37400]',
    stripe: 'border-l-[#E37400]',
  },
  yellow: {
    card: 'bg-[#FEF7E0] border-[#FEEFC3] hover:bg-[#FEEFC3]/80',
    title: 'text-[#B06000]',
    dot: 'bg-[#B06000]',
    stripe: 'border-l-[#B06000]',
  },
  gray: {
    card: 'bg-[#F1F3F4] border-[#E8EAED] hover:bg-[#E8EAED]/80',
    title: 'text-[#3C4043]',
    dot: 'bg-[#5F6368]',
    stripe: 'border-l-[#5F6368]',
  },
}
