import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App'
import { applyBuilderRouteAuth } from '@/lib/builder-route'
import './index.css'

applyBuilderRouteAuth()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
