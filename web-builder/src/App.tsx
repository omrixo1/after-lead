import { StorePreviewApp } from '@/StorePreviewApp'
import { Editor } from '@/editor/Editor'
import { PreviewApp } from '@/PreviewApp'
import { isBuilderRoute } from '@/lib/builder-route'
import { isStorePreviewRoute } from '@/lib/store-preview-route'

function isPreviewRoute() {
  return (
    window.location.hash === '#/preview' ||
    window.location.pathname.endsWith('/preview')
  )
}

export default function App() {
  if (isStorePreviewRoute()) return <StorePreviewApp />
  if (isPreviewRoute()) return <PreviewApp />
  return <Editor mode={isBuilderRoute() ? 'page' : 'standalone'} />
}
