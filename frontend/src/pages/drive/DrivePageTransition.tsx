import { Outlet, useLocation } from 'react-router-dom'

export function DrivePageTransition() {
  const location = useLocation()
  return (
    <div key={location.pathname} className="idea-dump-page-enter min-w-0">
      <Outlet />
    </div>
  )
}
