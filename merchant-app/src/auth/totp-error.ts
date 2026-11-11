// i18n-ignore-file — error class name / sentinel, never rendered.

/** Levée par login() quand le compte exige une vérification TOTP (2FA). */
export class TotpRequiredError extends Error {
  readonly challengeToken: string

  constructor(challengeToken: string) {
    super('TOTP_REQUIRED')
    this.name = 'TotpRequiredError'
    this.challengeToken = challengeToken
  }
}
