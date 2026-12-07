import type { CategorySummary } from '../../../lib/homeView/categories'
export function CategoryBar({ categories, onSelect }: { categories: CategorySummary[]; onSelect: (category: CategorySummary) => void }) {
  if (!categories.length) return null
  return <nav className="hv-categories" aria-label="Categorie della casa">{categories.map((category) => <button type="button" className="hv-category" key={category.id} onClick={() => onSelect(category)}>
    <span>{category.label}</span><small>{category.summary}</small>
  </button>)}</nav>
}
