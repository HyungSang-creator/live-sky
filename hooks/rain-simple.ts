import { abs, composer, floor, fract, picture, shader, shapes, sin, size, smoothstep, time, vec2, vec4 } from 'claude-code/shader'

// Rain falling and nothing else: no pool, no boat, no umbrella, no pointer. Lengths are in points.

/** How far a drop drifts sideways for each point it falls. */
const SLANT = 0.06

const hash = (n: number) => fract(sin(n * 12.9898 + 4.1414) * 43758.5453)
const hash2 = (x: number, y: number) => fract(sin(x * 12.9898 + y * 78.233) * 43758.5453)
const spot = (x: number, y: number) => vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1)
/** The message box's top edge, or the window's foot while the app doesn't say where the box is. */
const foot = () => (composer.z - composer.x > 0.02 ? composer.w * size.y : -60)

const ground = picture(() => vec4(0.098, 0.098, 0.098, 1))

/** Thin slips, the near ones longer, brighter and quicker. They fade out just above the message box. */
const rain = shapes({ count: 4, instances: 150, cover: 0.03, draw: 'strip' }, (v, i) => {
  const near = i < 50 ? 1 : 0
  const tall = size.y + 40
  const speed = near > 0.5 ? 720 + 260 * hash(i + 1) : 430 + 200 * hash(i + 1)
  const u = (time * speed) / tall + hash(i + 50)
  const n = floor(u)
  const y = tall * (1 - u + n) - 20
  const at = hash2(i + 3, n % 997) * (size.x + 80) - 80
  const long = near > 0.5 ? 9 + 5 * hash(i + 20) : 7 + 6 * hash(i + 20)
  const up = floor(v / 2)
  const side = (v % 2) * 2 - 1
  const yy = y + up * long
  const seen = smoothstep(0, 50, y - foot())
  const light = near > 0.5 ? 0.3 + 0.1 * hash(i + 70) : 0.16 + 0.14 * hash(i + 70)
  return {
    at: spot(at + yy * SLANT + side * (near > 0.5 ? 0.75 : 0.65), yy),
    a: vec4(light * seen, up, side, 0),
    hide: seen <= 0,
  }
}, p => {
  const a = p.a.x * (1 - p.a.y * 0.85) * smoothstep(1, 0.4, abs(p.a.z))
  return vec4(0.66 * a, 0.75 * a, 0.83 * a, a)
})

export default shader({ fps: 30, passes: [ground, rain] })
