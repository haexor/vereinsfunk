import { describe, expect, it } from 'vitest'
import { EFFECTS } from './effects/index.js'
import { fragmentShader } from './shader.js'

describe('fragmentShader', () => {
  it.each(Object.keys(EFFECTS) as (keyof typeof EFFECTS)[])('contains only the effect %s', (key) => {
    const source = fragmentShader(EFFECTS[key])
    expect(source.startsWith('#version 300 es\n')).toBe(true)
    expect(source).toContain(EFFECTS[key].glsl)
    expect(source.match(/vec3 material\(vec2 p\)/g)).toHaveLength(1)
  })

  it.each(Object.keys(EFFECTS) as (keyof typeof EFFECTS)[])('squares by multiplying in %s, because pow() of a negative number is undefined', (key) => {
    expect(fragmentShader(EFFECTS[key])).not.toMatch(/, 2\.\)( \*|\)|;)(?<=pow\(.*)/)
  })

  it('writes whole numbers as GLSL floats', () => {
    expect(fragmentShader({ ...EFFECTS.gold, stars: 1 })).toContain('const float STARS = 1.0;')
  })
})
