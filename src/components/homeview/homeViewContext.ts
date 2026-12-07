import { createContext, useContext } from 'react'

/**
 * Vero quando un componente è montato dentro `HomeViewShell`. Serve a evitare
 * doppioni con la shell: per esempio la campanella dell'header della Casa, le
 * cui notifiche vivono nel Centro di controllo (badge sul pulsante Controlli).
 * Fuori dalla shell (griglia legacy, regia) il default è `false`.
 */
export const InHomeViewShellContext = createContext(false)

export function useInHomeViewShell(): boolean {
  return useContext(InHomeViewShellContext)
}
