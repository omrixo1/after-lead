import { Outlet, useLocation } from 'react-router-dom'

/** Transition douce entre accueil et vue dossier. */
export function IdeaDumpPageTransition() {
  const location = useLocation()
  return (
    <div key={location.pathname} className="idea-dump-page-enter min-w-0">
      <Outlet />
    </div>
  )
}
