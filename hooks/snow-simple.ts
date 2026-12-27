import { clamp, composer, cos, fract, picture, px, shader, shapes, sin, size, smoothstep, time, vec2, vec3, vec4, sqrt } from 'claude-code/shader'

// Snow falling and nothing else: no pile, no balls, no pointer. Lengths are in points.

const hash = (n: number) => fract(sin(n * 12.9898 + 4.1414) * 43758.5453)
const spot = (x: number, y: number) => vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1)
/** The message box's top edge, or the window's foot while the app doesn't say where the box is. */
const foot = () => (composer.z - composer.x > 0.02 ? composer.w * size.y : -60)

const ground = picture(() => vec4(0.098, 0.098, 0.098, 1))

/** Flecks on the wind: far ones small, dim and slow. They fade out just above the message box. */
const flecks = shapes(
  { count: 1, instances: 150, cover: 0.03, draw: 'points' },
  (_v, i) => {
    const near = hash(i + 1)
    const tall = size.y + 40
    const y = size.y + 20 - ((hash(i + 200) * tall + time * (16 + near * 26)) % tall)
    const x = hash(i + 400) * (size.x + 60) - 30 + sin(time * (0.25 + 0.3 * hash(i + 600)) + i) * (10 + 16 * near)
    const seen = smoothstep(0, 50, y - foot())
    return {
      at: spot(x, y),
      size: clamp((1.7 + near * 2.2) / px, 1, 16),
      a: vec4((0.3 + near * 0.5) * seen, i, 0, 0),
      hide: seen <= 0,
    }
  },
  q => {
    // A small uneven slip, each at its own slant.
    const cx = q.coord.x - 0.5
    const cy = q.coord.y - 0.5
    const cs = cos(q.a.y)
    const sn = sin(q.a.y)
    const u = cx * cs + cy * sn
    const v = (cy * cs - cx * sn) * 1.6
    const a = q.a.x * smoothstep(0.5, 0.32, sqrt(u * u + v * v))
    return vec4(vec3(0.72 * a, 0.71 * a, 0.69 * a), a)
  },
)

export default shader({ fps: 30, passes: [ground, flecks] })
