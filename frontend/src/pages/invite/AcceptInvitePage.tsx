import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { acceptPlatformInvitation } from '@/lib/platform-admin-api'

export function AcceptInvitePage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, setPending] = useState(false)

  if (!token) {
    return (
      <main className="mx-auto max-w-md px-6 py-16">
        <h1 className="text-2xl font-semibold">Invitation</h1>
        <p className="mt-2 text-sm text-muted-foreground">Lien incomplet. Demandez une nouvelle invitation.</p>
      </main>
    )
  }

  if (done) {
    return (
      <main className="mx-auto max-w-md px-6 py-16">
        <h1 className="text-2xl font-semibold">Compte créé</h1>
        <p className="mt-2 text-sm text-muted-foreground">Vous pouvez maintenant vous connecter.</p>
        <Link to="/login" className="mt-6 inline-block text-sm underline">
          Aller à la connexion
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Rejoindre After Lead</h1>
      <p className="mt-2 text-sm text-muted-foreground">Choisissez le mot de passe de votre compte admin.</p>
      <form
        className="mt-6 space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (password !== confirm) {
            setError('Les mots de passe ne correspondent pas.')
            return
          }
          setPending(true)
          setError(null)
          void acceptPlatformInvitation({ token, name, password })
            .then(() => setDone(true))
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Invitation refusée.'))
            .finally(() => setPending(false))
        }}
      >
        <Input placeholder="Nom" value={name} onChange={(event) => setName(event.target.value)} required />
        <Input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          minLength={12}
        />
        <Input
          type="password"
          placeholder="Confirmer"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
          minLength={12}
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" disabled={pending}>
          Créer le compte
        </Button>
      </form>
    </main>
  )
}
