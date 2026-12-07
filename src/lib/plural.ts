/** Plurale italiano: `plural(1, 'luce', 'luci')` → «1 luce», `plural(2, 'luce', 'luci')` → «2 luci». Zero usa il plurale. */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
