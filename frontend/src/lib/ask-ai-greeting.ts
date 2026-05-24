export function askAiTimeGreeting(locale = 'fr-FR'): string {
  const hour = new Date().getHours()
  if (locale.startsWith('fr')) {
    if (hour < 12) return 'Bonjour.'
    if (hour < 18) return 'Bon après-midi.'
    return 'Bonsoir.'
  }
  if (hour < 12) return 'Good morning.'
  if (hour < 18) return 'Good afternoon.'
  return 'Good evening.'
}
