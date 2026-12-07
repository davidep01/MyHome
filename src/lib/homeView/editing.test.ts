import { expect, it } from 'vitest'
import { moveItem } from './editing'
it('riordina in modo stabile senza mutare e mantiene i limiti', () => {
  const original = ['a', 'b', 'c']
  expect(moveItem(original, 1, -1)).toEqual(['b', 'a', 'c'])
  expect(moveItem(original, 1, 1)).toEqual(['a', 'c', 'b'])
  expect(moveItem(original, 0, -1)).toEqual(original)
  expect(moveItem(original, 2, 1)).toEqual(original)
  expect(original).toEqual(['a', 'b', 'c'])
})
