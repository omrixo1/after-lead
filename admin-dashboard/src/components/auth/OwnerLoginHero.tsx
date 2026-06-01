import { AfterLeadLogo } from '@/components/layout/after-lead-logo'

import './owner-login-hero.css'

export function OwnerLoginHero() {
  return (
    <aside className="owner-login-hero relative hidden min-h-[calc(100svh-4rem)] flex-col lg:flex">
      <div className="owner-login-hero__ambient" aria-hidden />
      <div className="owner-login-hero__arc" aria-hidden />

      <div className="owner-login-hero__body">
        <div className="owner-login-hero__brand">
          <AfterLeadLogo markOnly className="h-8 w-auto" />
          <span className="owner-login-hero__wordmark">After Lead</span>
        </div>

        <div className="owner-login-hero__copy">
          <p className="owner-login-hero__eyebrow">Administration plateforme</p>
          <h2 className="owner-login-hero__title">
            Pilotage central,
            <br />
            <em>tenants &amp; comptes.</em>
          </h2>
          <p className="owner-login-hero__subtitle">
            Gérez les espaces marchands, les utilisateurs et la configuration globale After Lead.
          </p>

          <div className="owner-login-hero__line" aria-hidden />
        </div>
      </div>
    </aside>
  )
}
