import { describe, expect, it } from 'vitest'
import { crispPx } from './crispPx'

describe('crispPx', () => {
  it.each([
    ['배율 1', 24, 24, 1, 24],
    ['데스크톱 줌 0.9', 24, 24, 0.9, 24 / 0.9],
    ['125% × 0.9', 24, 24, 1.125, 24 / 1.125],
    ['150%', 24, 24, 1.5, 48 / 1.5],
    ['150% × 0.9, 48px', 48, 24, 1.35, 72 / 1.35],
    ['최소 1배', 12, 12, 0.5, 12 / 0.5],
  ])('%s: crispPx(%s, %s, %s) → %s', (_label, base, grid, dpr, expected) => {
    expect(crispPx(base, grid, dpr)).toBe(expected)
  })
})
