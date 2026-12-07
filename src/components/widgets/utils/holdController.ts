/**
 * Logica pura della pressione prolungata per le azioni a impulso (cancello):
 * un tap breve NON agisce (suggerisce soltanto), l'azione parte solo dopo
 * `durationMs` di pressione continua. Separata dal componente per essere
 * testabile senza DOM.
 */
export interface HoldControllerOptions {
  durationMs: number
  isDisabled: () => boolean
  onActivate: () => void
  /** Rilascio prima della soglia (tap): mostra «Tieni premuto…». */
  onHint: () => void
  onHoldingChange: (holding: boolean) => void
}

export function createHoldController(options: HoldControllerOptions) {
  let timer: ReturnType<typeof setTimeout> | null = null
  const clear = () => { if (timer) clearTimeout(timer); timer = null }
  return {
    begin() {
      if (options.isDisabled() || timer) return
      options.onHoldingChange(true)
      timer = setTimeout(() => {
        timer = null
        options.onHoldingChange(false)
        if (!options.isDisabled()) options.onActivate()
      }, options.durationMs)
    },
    /** `early` = rilascio volontario (puntatore/tasto sollevato). */
    release(early: boolean) {
      const was = timer !== null
      clear()
      options.onHoldingChange(false)
      if (early && was) options.onHint()
    },
    dispose: clear,
  }
}
