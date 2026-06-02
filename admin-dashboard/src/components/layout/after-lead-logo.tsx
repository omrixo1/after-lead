import { cn } from '@/lib/utils'

/** Source asset: frontend/public/logo/logo after lead.svg */
export const AFTER_LEAD_LOGO_SRC = '/logo/logo%20after%20lead.svg'

type AfterLeadLogoProps = {
  /** Affiche uniquement le symbole orange (sidebar repliée). */
  markOnly?: boolean
  className?: string
}

type AdminSidebarBrandProps = {
  collapsed?: boolean
  className?: string
}

export function AdminSidebarBrand({ collapsed = false, className }: AdminSidebarBrandProps) {
  if (collapsed) {
    return (
      <span className={cn('inline-flex', className)} aria-label="After Lead Admin">
        <AfterLeadLogo markOnly className="h-5 w-auto max-w-full" />
      </span>
    )
  }

  return (
    <div
      className={cn('flex min-w-0 items-center gap-1.5', className)}
      aria-label="After Lead Admin"
    >
      <AfterLeadLogo className="h-3.5 min-w-0 w-auto max-w-[6.25rem] shrink" />
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Admin
      </span>
    </div>
  )
}

export function AfterLeadLogo({ markOnly = false, className }: AfterLeadLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={markOnly ? '0 0 200 123.07' : '0 0 1033 123.07'}
      role="img"
      aria-label="After Lead"
      className={cn('block h-4 w-auto shrink-0', className)}
      preserveAspectRatio="xMinYMid meet"
    >
      <path
        fill="#fc5a31"
        d="M0,122.99C39.57,83.43,80.57,43.15,120.21,3.54c2.27-2.27,5.34-3.54,8.55-3.54h52.69v78.63c0,1.86,1.51,3.37,3.37,3.37h32.31s0,40.99,0,40.99h-36.44c-.23-11.8.17-24.88.05-36.9-.02-1.85-1.52-3.34-3.38-3.34-4.35,0-8.17,0-12.7,0-.92,0-1.81.36-2.46,1.01-12.31,12.31-25.91,25.93-38.22,38.24-.64.64-1.5.99-2.4.98-40.29-.23-81.32.25-121.59,0Z"
      />
      {!markOnly ? (
        <g className="fill-[#525866] dark:fill-[#94A3B8]">
          <path d="M303.93,2.7l-47.63,120.37h24.42l10.83-28.37h50.55l10.83,28.37h24.59L331.09,2.7h-27.17ZM299.45,74.06l17.37-45.57,17.37,45.57h-34.73Z" />
          <path d="M471.75,94.69v-39.55h19.26v-18.06h-19.26V9.23h-22.35v27.86h-38.35v-6.36c0-7.74,1.72-9.46,9.46-9.46h15.13V2.7h-24.59c-14.62,0-22.35,7.74-22.35,22.35v12.04h-17.54v18.06h17.54v67.92h22.35V55.15h38.35v45.57c0,14.62,7.74,22.35,22.35,22.35h21.84v-18.91h-12.38c-7.74,0-9.46-1.72-9.46-9.46Z" />
          <path d="M538.64,33.65c-25.79,0-40.92,18.92-40.92,44.71,0,28.37,19.43,44.71,40.92,44.71s34.73-12.04,38.86-28.89h-22.18c-1.55,5.85-6.71,10.83-15.13,10.83h-1.38c-9.29,0-18.57-7.74-19.43-19.6h58.12c.17-2.75.34-5.5.34-8.08,0-24.93-13.41-43.68-39.21-43.68ZM519.38,68.21c.52-10.32,8.43-16.51,17.71-16.51h1.37c9.29,0,17.2,6.19,17.71,16.51h-36.8Z" />
          <path d="M611.89,54.29v-17.2h-22.35v85.98h22.35v-44.71c0-14.62,6.88-21.49,21.49-21.49h7.74v-20.63h-4.3c-12.9,0-21.49,6.88-24.93,18.06Z" />
          <polygon points="704.75 2.7 681.53 2.7 681.53 123.07 772.67 123.07 772.67 102.43 704.75 102.43 704.75 2.7" />
          <path d="M816.51,33.65c-25.79,0-40.92,18.92-40.92,44.71,0,28.37,19.43,44.71,40.92,44.71s34.73-12.04,38.86-28.89h-22.18c-1.55,5.85-6.71,10.83-15.13,10.83h-1.38c-9.29,0-18.57-7.74-19.43-19.6h58.12c.17-2.75.34-5.5.34-8.08,0-24.93-13.41-43.68-39.21-43.68ZM797.26,68.21c.52-10.32,8.43-16.51,17.71-16.51h1.37c9.29,0,17.2,6.19,17.71,16.51h-36.8Z" />
          <path d="M937.22,64.6c0-20.12-14.62-30.95-36.11-30.95s-35.25,12.21-36.97,28.37h22.35c.52-4.99,5.5-10.32,13.93-10.32h1.38c8.43,0,13.76,6.02,13.76,13.76v2.06l-21.67,1.89c-17.02,1.38-31.47,9.8-31.47,28.37,0,15.47,12.73,25.28,28.2,25.28,11.18,0,20.29-4.81,25.45-12.21.17,3.96.52,7.91,1.03,10.49h20.98c-.86-6.02-.86-13.76-.86-18.91v-37.83ZM915.56,86.27c0,11.18-9.11,18.74-19.09,18.74h-1.38c-6.02,0-10.66-3.44-10.66-8.77,0-7.05,6.88-9.97,12.55-10.49l18.57-1.89v2.41Z" />
          <path d="M1010.65.98v45.57c-3.44-6.02-12.72-12.9-24.76-12.9-24.93,0-38.17,21.49-38.17,44.71s13.24,44.71,38.17,44.71c12.04,0,21.32-6.88,24.76-12.9v11.18h22.35V.98h-22.35ZM991.04,105.01h-1.37c-11.18,0-19.6-10.49-19.6-26.82s8.43-26.48,19.6-26.48h1.37c10.32,0,19.6,10.32,19.6,26.65s-9.28,26.65-19.6,26.65Z" />
        </g>
      ) : null}
    </svg>
  )
}
