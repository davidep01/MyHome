import type { ReactNode } from 'react'
import { useGuestMode } from '../../hooks/useGuestMode'

/** Smonta il contenuto personale: niente timer, query o markup dietro un velo. */
export function PersonalOnly({ children }: { children: ReactNode }) {
  return useGuestMode() ? null : children
}
