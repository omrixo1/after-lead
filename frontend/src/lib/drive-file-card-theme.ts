import type { DrivePreviewKind } from '@/lib/drive-preview'

export type DriveFileCardTheme = {
  thumbBg: string
  iconWrapper: string
  icon: string
}

export function driveFileCardTheme(
  mime: string,
  name: string,
  previewKind: DrivePreviewKind,
): DriveFileCardTheme {
  const lower = name.toLowerCase()

  if (previewKind === 'image') {
    return {
      thumbBg: 'bg-[#F1F3F4] dark:bg-muted/50',
      iconWrapper: 'bg-white/90 shadow-sm dark:bg-card/90',
      icon: 'text-[#5F6368] dark:text-muted-foreground',
    }
  }

  if (previewKind === 'pdf' || mime.includes('pdf') || lower.endsWith('.pdf')) {
    return {
      thumbBg: 'bg-[#FCE8E6] dark:bg-red-950/30',
      iconWrapper: 'bg-transparent shadow-none',
      icon: 'text-[#E5252A]',
    }
  }

  if (
    mime.includes('word') ||
    mime.includes('document') ||
    lower.endsWith('.doc') ||
    lower.endsWith('.docx')
  ) {
    return {
      thumbBg: 'bg-[#E8F0FE] dark:bg-blue-950/30',
      iconWrapper: 'bg-white shadow-sm',
      icon: 'text-[#1A73E8]',
    }
  }

  if (
    mime.includes('sheet') ||
    mime.includes('excel') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.csv')
  ) {
    return {
      thumbBg: 'bg-[#E6F4EA] dark:bg-green-950/30',
      iconWrapper: 'bg-white shadow-sm',
      icon: 'text-[#188038]',
    }
  }

  if (
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    lower.endsWith('.ppt') ||
    lower.endsWith('.pptx') ||
    lower.endsWith('.potx')
  ) {
    return {
      thumbBg: 'bg-[#FBECE9] dark:bg-orange-950/35',
      iconWrapper: 'bg-transparent shadow-none',
      icon: 'text-[#D24726]',
    }
  }

  if (
    /\.(exe|msi|app|bat|cmd|com|dmg)$/i.test(lower) ||
    mime.includes('executable')
  ) {
    return {
      thumbBg: 'bg-[#F1F3F4] dark:bg-muted/50',
      iconWrapper: 'bg-white shadow-sm dark:bg-card',
      icon: 'text-[#5F6368] dark:text-muted-foreground',
    }
  }

  if (previewKind === 'video' || mime.startsWith('video/')) {
    return {
      thumbBg: 'bg-[#F3E8FD] dark:bg-purple-950/30',
      iconWrapper: 'bg-white shadow-sm',
      icon: 'text-[#9334E6]',
    }
  }

  if (previewKind === 'audio' || mime.startsWith('audio/')) {
    return {
      thumbBg: 'bg-[#FEF7E0] dark:bg-amber-950/30',
      iconWrapper: 'bg-white shadow-sm',
      icon: 'text-[#E37400]',
    }
  }

  return {
    thumbBg: 'bg-[#F1F3F4] dark:bg-muted/50',
    iconWrapper: 'bg-white shadow-sm dark:bg-card',
    icon: 'text-[#5F6368] dark:text-muted-foreground',
  }
}
