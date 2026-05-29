import { AfterLeadLogo } from './after-lead-logo'

type LogoProps = {
  className?: string
  /** Logo complet (symbole + « After Lead »). Défaut : true */
  full?: boolean
  wordmarkClassName?: string
}

export function Logo({ className, full = true, wordmarkClassName }: LogoProps) {
  return (
    <AfterLeadLogo
      markOnly={!full}
      className={className}
      wordmarkClassName={wordmarkClassName}
    />
  )
}
