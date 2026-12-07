export const typography = {
  displayHero: 'text-[34px] md:text-[40px] font-semibold leading-[1.1] tracking-[-0.012em]',
  display: 'text-[28px] md:text-[34px] font-semibold leading-[1.16] tracking-[-0.012em]',
  title: 'text-[21px] font-semibold leading-[1.19] tracking-[-0.006em]',
  body: 'text-[17px] font-normal leading-[1.47] tracking-[-0.012em]',
  bodyStrong: 'text-[17px] font-semibold leading-[1.24] tracking-[-0.012em]',
  caption: 'text-sm font-normal leading-[1.43] tracking-[-0.01em]',
  captionStrong: 'text-sm font-semibold leading-[1.29] tracking-[-0.01em]',
  fine: 'text-xs font-normal leading-none tracking-[-0.01em]',
}

/**
 * Scala tipografica della tessera (K05): legata alla TAGLIA, non al componente.
 * Fonte dei numeri per i test; i valori vivono come custom property
 * `--card-*` su `.widget-card-shell[data-widget-size]` in `src/index.css`.
 * Valore/stato principale e nome crescono con la taglia; etichette mai < 12px.
 */
export const cardTypeScale = {
  XS: { value: [17, 22], name: [15, 20], state: [14, 20] },
  S: { value: [17, 22], name: [15, 20], state: [14, 20] },
  M: { value: [20, 28], name: [15, 20], state: [14, 20] },
  L: { value: [24, 34], name: [17, 24], state: [15, 22] },
  XL: { value: [24, 34], name: [17, 24], state: [15, 22] },
} as const
/** Minimo assoluto di qualunque testo sul kiosk (HIG Typography: minimo 11 pt iOS, qui 12 px per lettura a distanza). */
export const CARD_LABEL_MIN_PX = 12
