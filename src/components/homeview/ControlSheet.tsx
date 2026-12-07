import { GlassSheet } from '../glass/GlassSheet'
import { ControlCenter } from './ControlCenter'

/** Centro di controllo (superficie 3 di 4): sheet a destra, un solo sheet modale per volta (HIG sheets.md). */
export function ControlSheet({ open, onClose, onCleanScreen, onCustomize }: { open: boolean; onClose: () => void; onCleanScreen: () => void; onCustomize?: () => void }) {
  return (
    <GlassSheet open={open} onClose={onClose} side="right" title="Controlli" ariaLabel="Centro di controllo">
      <ControlCenter onClose={onClose} onCleanScreen={onCleanScreen} onCustomize={onCustomize} />
    </GlassSheet>
  )
}
