import { LEGAL } from '@/lib/legal'

export function MailLink({ email }: { email: string }) {
  return (
    <a href={`mailto:${email}`} className="text-brand hover:underline">
      {email}
    </a>
  )
}

export const legalVars = LEGAL
