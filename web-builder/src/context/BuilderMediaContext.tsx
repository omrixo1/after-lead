import { createContext, useContext, type ReactNode } from 'react'

const BuilderMediaContext = createContext<{
  accessToken: string | null
  storefrontHost: string | null
}>({
  accessToken: null,
  storefrontHost: null,
})

export function BuilderMediaProvider({
  children,
  accessToken = null,
  storefrontHost = null,
}: {
  children: ReactNode
  accessToken?: string | null
  storefrontHost?: string | null
}) {
  return (
    <BuilderMediaContext.Provider value={{ accessToken, storefrontHost }}>
      {children}
    </BuilderMediaContext.Provider>
  )
}

export function useBuilderMediaContext() {
  return useContext(BuilderMediaContext)
}
