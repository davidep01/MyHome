import type { CategorySummary } from '../../../lib/homeView/categories'

/** Chip delle categorie: larghezza fissa, stanno in testa alla striscia e non si spostano mai. */
export function CategoryChips({ categories, onSelect }: { categories: CategorySummary[]; onSelect: (category: CategorySummary) => void }) {
  return <>{categories.map((category) => <button type="button" className="hv-chip" key={category.id} onClick={() => onSelect(category)}>
    <span>{category.label}</span><small>{category.summary}</small>
  </button>)}</>
}
