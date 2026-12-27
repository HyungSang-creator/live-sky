import {
  abs, buffer, clamp, composer, cos, dt, exp, first, floor, fract, max, min, mix, picture, pointers,
  px, shader, shapes, sign, sin, size, smoothstep, sqrt, time, turn, vec2, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Rain over a pool as wide as the chat, at the height of the message box's top edge, with a paper
// boat on it and an umbrella under a held press, which can be left standing in the boat. Lengths are in points, x from the pool's left end
// and y up from that edge.

const COLUMNS = 256
/** How far the pool runs on past the sides, so no end of it shows. */
const PAST = 16
/** Drops that land and splash, and fainter ones far behind. */
const NEAR = 34
const FAR = 76
/** How far a drop drifts sideways for each point it falls. */
const SLANT = 0.06
const LOW = 15
const FULL = 34
/** The umbrella: half its width, its height, and how far the hand is below its rim. */
const WIDE = 45
const TALL = 27
const GRIP = 36
/** A fall into the water faster than this turns the boat right over. */
const FLIPS = 560

const isPlaced = () => composer.z - composer.x > 0.02
// The box is in the middle of the chat, so the nearer side of the window says how wide the chat
// is: what is beyond that lies behind a sidebar.
const middle = () => ((composer.x + composer.z) / 2) * size.x
const half = () => max(60, min(middle(), size.x - middle())) + PAST
const left = () => middle() - half()
const top = () => composer.w * size.y
const width = () => half() * 2
const step = () => min(dt, 0.05)
const hash = (n: number) => fract(sin(n * 12.9898 + 4.1414) * 43758.5453)
const hash2 = (x: number, y: number) => fract(sin(x * 12.9898 + y * 78.233) * 43758.5453)

// A near drop falls again and again, each time somewhere else. All of it follows from the time, so
// the picture and the water agree on where and when it lands.
const sky = () => max(80, size.y - top() + 30)
const period = (i: number) => sky() / (720 + 260 * hash(i + 1))
const falls = (i: number, t: number) => t / period(i) + hash(i + 50)
const landX = (i: number, n: number) => hash2(i + 3, n % 997) * width()
/** Its landings so far, and in the fraction how long since the last. */
const lands = (i: number, t: number) => falls(i, t) - 1 + poolLevel() / sky()

/*
 * State, a texel each:
 *   0: boat x, y, angle, 1 while held       1: boat speed across, up, spin, 1 once it is there
 *   2: umbrella x, y, open, tilt            3: umbrella speed across, up, press (1 boat, 2 umbrella, 3 neither),
 *      how far it is set in the boat, 0 to 1
 *   4: level, splash age, splash x, force   5: pointer x, y, 1 if seen, 0
 *   6: pointer speed across, up, how hard it stirs the water, 0
 */
const things: Buffer = buffer({ size: [8, 1], float: 32, filter: 'nearest' }, p => {
  const col = floor(p.cell.x)
  if (first) return col === 4 ? vec4(LOW, 99, 0, 0) : vec4(0, 0, 0, 0)
  const h = step()
  const W = width()
  const b0 = things.at(vec2(0, 0))
  const b1 = things.at(vec2(1, 0))
  const u0 = things.at(vec2(2, 0))
  const u1 = things.at(vec2(3, 0))
  const w0 = things.at(vec2(4, 0))
  const m0 = things.at(vec2(5, 0))
  const m1 = things.at(vec2(6, 0))

  let mx = m0.x
  let my = m0.y
  let isSeen = 0
  let isDown = 0
  let isNew = 0
  let held = 0
  for (const q of pointers) {
    if (q.gone <= 0) {
      mx = q.at.x - left()
      my = q.at.y - top()
      isSeen = 1
      if (q.down > 0.5) {
        isDown = 1
        held = q.age
        if (q.age <= 0) isNew = 1
      }
    }
  }
  const isKnown = isSeen > 0.5 && m0.z > 0.5
  const mvx = isKnown ? mix(m1.x, clamp((mx - m0.x) / max(h, 0.008), -2400, 2400), 0.5) : 0
  const mvy = isKnown ? mix(m1.y, clamp((my - m0.y) / max(h, 0.008), -2400, 2400), 0.5) : 0

  let x = b0.x
  let y = b0.y
  let angle = b0.z
  let vx = b1.x
  let vy = b1.y
  let spin = b1.z
  let isThere = b1.w
  let level = w0.x
  let age = min(99, w0.y + h)
  let splashX = w0.z
  let force = w0.w
  if (isPlaced()) {
    level = min(FULL, level + 0.22 * h)
    if (isThere < 0.5) {
      isThere = 1
      x = W * 0.7
      y = level
    }
  }

  // A press takes the boat, or else opens the umbrella; below the pool it is for the message box.
  let press = isDown > 0.5 ? u1.z : 0
  let set = u1.w
  if (isNew > 0.5 && isPlaced()) {
    const ex = mx - x
    const ey = my - y - 6
    press = my < -4 ? 3 : ex * ex + ey * ey < 34 * 34 ? 1 : 2
    if (set > 0) {
      // There is one umbrella: while it stands in the boat it is taken from there, by cloth or stick.
      const gx = mx - u0.x
      const gy = my - u0.y + GRIP
      const cs = cos(u0.w)
      const sn = sin(u0.w)
      const px0 = gx * cs + gy * sn
      const py0 = gy * cs - gx * sn - GRIP
      const cx = px0 / (WIDE + 4)
      const cy = py0 / (TALL + 8)
      const isOnIt = (cx * cx + cy * cy < 1 && py0 > -6) || (abs(px0) < 8 && py0 <= -6 && py0 > 27 - GRIP)
      if (isOnIt) {
        press = 2
        set = 0
      } else if (press === 2) press = 3
    }
  }
  // Let go with its foot over the boat, it stays there.
  if (u1.z === 2 && isDown < 0.5 && u0.z > 0.5) {
    const foot = u0.y - GRIP - y
    if (abs(u0.x - x) < 32 && foot > -20 && foot < 38) set = 0.01
  }

  const surf = surfaceAt(x)
  const slope = (surfaceAt(x + 16) - surfaceAt(x - 16)) / 32
  if (press === 1) {
    vx = clamp(vx + ((mx - x) * 170 - vx * 20) * h, -1500, 1500)
    vy = clamp(vy + ((my - 6 - y) * 170 - vy * 20) * h, -1500, 1500)
    // It swings by its top as it is carried.
    spin += (-70 * sin(angle - clamp(vx * -0.0012, -0.7, 0.7)) - 9 * spin) * h
  } else {
    const deep = surf - y
    const isWet = deep > -7
    if (isWet) {
      if (vy < -200 && age > 0.25) {
        age = 0
        splashX = x
        force = min(1, vy / -900)
        if (vy < -FLIPS) spin = (vx >= 0 ? -1 : 1) * 23
      }
      vy += (clamp(deep, -7, 16) * 150 - vy * 7) * h
      // The umbrella catches the wind.
      vx += (slope * -700 + (set > 0 ? 24 : 7) * sin(time * 0.13) - vx * 0.9) * h
      spin += (-48 * sin(angle - clamp(slope * 1.3, -0.6, 0.6)) - 3.2 * spin) * h
    } else {
      vy -= 1100 * h
      spin -= spin * 0.6 * h
    }
    vx = clamp(vx, -900, 900)
    vy = clamp(vy, -1100, 700)
  }
  x += vx * h
  y += vy * h
  angle += spin * h
  // Once over, it counts from the start again.
  angle -= floor((angle + 3.14159) / 6.28318) * 6.28318
  if (y < surf - 24) {
    y = surf - 24
    vy = max(0, vy)
  }
  const shore = PAST + 32
  if (x < shore || x > W - shore) {
    x = clamp(x, shore, W - shore)
    vx *= -0.5
  }

  const isUp = set > 0 || (press === 2 && (held > 0.12 || u0.z > 0.5))
  let ux = u0.x
  let uy = u0.y
  let uvx = u1.x
  let uvy = u1.y
  if (set > 0) {
    // It slips into its place, then goes wherever the boat does.
    set = min(1, set + 7 * h)
    ux = mix(ux, x - 2 * sin(angle), set)
    uy = mix(uy, y + 2 * cos(angle) + GRIP, set)
    uvx = 0
    uvy = 0
  } else if (u0.z < 0.02) {
    ux = mx
    uy = my + GRIP
    uvx = 0
    uvy = 0
  } else {
    uvx = clamp(uvx + ((mx - ux) * 260 - uvx * 26) * h, -2400, 2400)
    uvy = clamp(uvy + ((my + GRIP - uy) * 260 - uvy * 26) * h, -2400, 2400)
    ux += uvx * h
    uy += uvy * h
  }
  const open = mix(u0.z, isUp ? 1 : 0, 1 - exp((isUp ? -13 : -18) * h))
  const lean = set > 0 ? mix(u0.w, angle, set) : mix(u0.w, clamp(uvx * -0.0007, -0.45, 0.45), 1 - exp(-10 * h))

  if (col === 0) return vec4(x, y, angle, press === 1 ? 1 : 0)
  if (col === 1) return vec4(vx, vy, spin, isThere)
  if (col === 2) return vec4(ux, uy, open, lean)
  if (col === 3) return vec4(uvx, uvy, press, set)
  if (col === 4) return vec4(level, age, splashX, force)
  if (col === 5) return vec4(mx, my, isSeen, 0)
  // How deep the pointer is in the water; a boat in the hand stirs it with its hull instead.
  const dip = isKnown && press !== 1 && my > -4 ? smoothstep(5, -4, my - surfaceAt(mx)) : 0
  return vec4(mvx, mvy, dip, 0)
})

const poolLevel = () => things.at(vec2(4, 0)).x

/** Whether the umbrella keeps a drop off that would land at `x`, and how high it is stopped. */
const roofOver = (x: number) => {
  const u = things.at(vec2(2, 0))
  // Its middle, as it leans about its foot; upside down it keeps nothing off.
  const mid = u.x - GRIP * sin(u.w)
  const rim = u.y - GRIP + GRIP * cos(u.w)
  const at = (x + (rim - poolLevel()) * SLANT - mid) / (WIDE * max(0.05, u.z))
  return u.z > 0.4 && abs(at) < 1 && rim > poolLevel() && cos(u.w) > 0.6 ? rim + TALL * sqrt(1 - at * at) : -1
}

/** The water: how far it is above or below its level, column by column, and how fast it moves. */
const water: Buffer = buffer({ size: [COLUMNS, 1], float: 32, filter: 'nearest', repeat: 2 }, p => {
  if (first) return vec4(0, 0, 0, 0)
  const c = floor(p.cell.x)
  const W = width()
  const x = ((c + 0.5) / COLUMNS) * W
  const me = water.at(vec2(c, 0))
  const a = water.at(vec2(max(0, c - 1), 0))
  const b = water.at(vec2(min(COLUMNS - 1, c + 1), 0))
  let v = me.y + 0.55 * ((a.x + b.x) / 2 - me.x) + 0.12 * ((a.y + b.y) / 2 - me.y)
  v = (v - me.x * 0.004) * 0.982

  if (turn === 0 && isPlaced()) {
    const wide = max(5, (W / COLUMNS) * 1.5)
    const bump = (at: number, far: number) => {
      const d = (x - at) / far
      return exp(-0.5 * d * d)
    }
    // A dent with the water it pushed out heaped round it, so the pool stays as full as it was.
    const dent = (at: number, far: number) => {
      const d = (x - at) / far
      return exp(-0.5 * d * d) * (1 - d * d)
    }
    // Drops that landed since the last frame.
    for (let i = 0; i < NEAR; i++) {
      const now = lands(i, time)
      if (floor(now) > floor(lands(i, time - dt))) {
        const at = landX(i, floor(now))
        if (roofOver(at) < 0) v -= (0.8 + 0.9 * hash(i + 90)) * dent(at, wide)
      }
    }
    // Water running off the umbrella's rim.
    const u = things.at(vec2(2, 0))
    if (u.z > 0.4 && cos(u.w) > 0.6) v -= 0.4 * hash(time * 7) * (dent(u.x - WIDE * u.z, wide) + dent(u.x + WIDE * u.z, wide))

    // The hull pushes the water as it goes up and down, and heaps it before it as it slides.
    const b0 = things.at(vec2(0, 0))
    const b1 = things.at(vec2(1, 0))
    const wet = smoothstep(16, 2, abs(b0.y - poolLevel()))
    v += wet * bump(b0.x, 17) * ((1 - ((x - b0.x) / 17) * ((x - b0.x) / 17)) * clamp(b1.y, -500, 500) * 0.0022 + ((x - b0.x) / 17) * clamp(b1.x, -600, 600) * 0.0016)
    const g = things.at(vec2(4, 0))
    if (g.y <= 0.001) v -= 8 * g.w * dent(g.z, 20)

    // So does the pointer drawn through it.
    const m0 = things.at(vec2(5, 0))
    const m1 = things.at(vec2(6, 0))
    v += m1.z * bump(m0.x, 13) * (((x - m0.x) / 13) * clamp(m1.x, -900, 900) * 0.0034 + (1 - ((x - m0.x) / 13) * ((x - m0.x) / 13)) * clamp(m1.y, -600, 600) * 0.0018)
  }
  v = clamp(v, -8, 8)
  return vec4(clamp(me.x + v, -22, 26), v, 0, 0)
})

/** The water's own movement at `x`, smooth between the columns. */
function waveAt(x: number): number {
  const u = clamp((x / width()) * COLUMNS - 0.5, 0, COLUMNS - 1)
  const c = floor(u + 0.5)
  const f = u - c
  const a = water.at(vec2(max(0, c - 1), 0)).x
  const m = water.at(vec2(c, 0)).x
  const b = water.at(vec2(min(COLUMNS - 1, c + 1), 0)).x
  return a * 0.5 * (0.5 - f) * (0.5 - f) + m * (0.75 - f * f) + b * 0.5 * (0.5 + f) * (0.5 + f)
}
/** How high the water stands at `x`. */
function surfaceAt(x: number): number {
  return max(3, things.at(vec2(4, 0)).x + waveAt(x) + 1.1 * sin(x * 0.021 + time * 0.9) + 0.6 * sin(x * 0.047 - time * 1.3))
}

const cover = (d: number) => clamp(0.5 - d / px, 0, 1)
/** Distance to a stick from a to b, `r` thick. */
const stick = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r: number) => {
  const ex = bx - ax
  const ey = by - ay
  const t = clamp(((x - ax) * ex + (y - ay) * ey) / max(0.01, ex * ex + ey * ey), 0, 1)
  const dx = x - ax - ex * t
  const dy = y - ay - ey * t
  return sqrt(dx * dx + dy * dy) - r
}
/** How far a point is to the right of the line from a to b: outside, for corners counted leftward. */
const past = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const ex = bx - ax
  const ey = by - ay
  return ((x - ax) * ey - (y - ay) * ex) / sqrt(ex * ex + ey * ey)
}
/** A color laid on by `a`. */
const tint = (r: number, g: number, b: number, a: number) => vec4(r * a, g * a, b * a, a)
const spot = (x: number, y: number) => vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1)

const ground = picture(() => vec4(0.098, 0.098, 0.098, 1))

/** The rain itself: thin slips, the near ones a little longer, brighter and quicker. */
const rain = shapes({ count: 4, instances: NEAR + FAR, cover: 0.02, draw: 'strip' }, (v, i) => {
  const isNear = i < NEAR
  const tall = sky()
  const u = isNear ? falls(i, time) : (time * (430 + 200 * hash(i + 1))) / tall + hash(i + 50)
  const n = floor(u)
  const y = tall * (1 - u + n)
  const at = landX(i, n)
  const long = isNear ? 9 + 5 * hash(i + 20) : 7 + 6 * hash(i + 20)
  const up = floor(v / 2)
  const side = (v % 2) * 2 - 1
  const pool = poolLevel()
  const yy = max(pool, y) + up * long
  const roof = roofOver(at)
  return {
    at: spot(left() + at + (yy - pool) * SLANT + side * (isNear ? 0.75 : 0.65), top() + yy),
    a: vec4(isNear ? 0.3 + 0.1 * hash(i + 70) : 0.16 + 0.14 * hash(i + 70), up, side, 0),
    hide: isPlaced() && (y < pool - long || (roof > 0 && y < roof)),
  }
}, p => {
  const a = p.a.x * (1 - p.a.y * 0.85) * smoothstep(1, 0.4, abs(p.a.z))
  return tint(0.66, 0.75, 0.83, a)
})

const POOL = 66
/** A folded paper boat. */
const boat = shapes({ count: 4, cover: 0.01, draw: 'strip' }, v => {
  const b = things.at(vec2(0, 0))
  return {
    at: spot(left() + b.x + ((v % 2) * 2 - 1) * 36, top() + b.y + 5 + (floor(v / 2) * 2 - 1) * 36),
    a: vec4(b.x, b.y, b.z, 0),
    hide: !isPlaced() || things.at(vec2(1, 0)).w < 0.5,
  }
}, p => {
  const dx = p.point.x - left() - p.a.x
  const dy = p.point.y - top() - p.a.y - 5
  const cs = cos(p.a.z)
  const sn = sin(p.a.z)
  const x = dx * cs + dy * sn
  const y = dy * cs - dx * sn + 5
  const ax = abs(x)
  let light = 0
  let alpha = 0
  const paint = (to: number, a: number) => {
    light = mix(light, to, a)
    alpha = mix(alpha, 1, a)
  }
  // The peak, folded down the middle, then the hull with its two raised ends before it.
  const peak = max(past(ax, y, 15, 0, 0, 27), -y)
  paint(x < 0 ? 0.86 : 0.74, cover(peak))
  const hull = max(max(past(ax, y, 16, -7, 30, 14), past(ax, y, 30, 14, 0, 4.5)), -7 - y)
  paint(x < 0 ? 0.95 : 0.885, cover(hull))
  // The fold from the middle of the rim down to each corner.
  const crease = max(abs(past(ax, y, 0, 4.5, 16, -7)) - 0.35, hull)
  paint(0.77, cover(crease) * 0.6)
  return tint(light, light, light * 0.985, alpha)
})

/** The pool, before the boat. */
const front = shapes({ count: 4, cover: 0.1, draw: 'strip' }, v => ({
  hide: !isPlaced(),
  at: spot((v % 2) * size.x, top() - 2 + floor(v / 2) * POOL),
}), p => {
  const x = p.point.x - left()
  const y = p.point.y - top()
  const s = surfaceAt(x)
  const slope = (surfaceAt(x + 2) - surfaceAt(x - 2)) / 4
  const under = (s - y) / sqrt(1 + slope * slope)
  const body = cover(-under)
  const deep = clamp((s - y) / 34, 0, 1)
  // The brink catches the light, more where a wave leans to it.
  const brink = smoothstep(2.1, 0.9, under) * clamp(0.62 + slope * 0.9, 0.3, 1)
  const down = sqrt(deep)
  const hue = (high: number, low: number, bright: number) => mix(mix(high, low, down), bright, brink)
  const a = body * mix(0.84, 0.97, deep)
  return tint(hue(0.25, 0.135, 0.66), hue(0.375, 0.19, 0.79), hue(0.46, 0.235, 0.87), a)
})

/** The umbrella, over the hand that holds the press, or with its foot down in the boat. */
const umbrella = shapes({ count: 4, cover: 0.03, draw: 'strip' }, v => {
  const u = things.at(vec2(2, 0))
  return {
    at: spot(left() + u.x + ((v % 2) * 2 - 1) * 74, top() + u.y - GRIP + (floor(v / 2) * 2 - 1) * 74),
    a: vec4(u.x, u.y, u.z, u.w),
    hide: !isPlaced() || u.z < 0.03,
  }
}, p => {
  const open = p.a.z
  // It leans about the hand.
  const gx = p.point.x - left() - p.a.x
  const gy = p.point.y - top() - p.a.y + GRIP
  const cs = cos(p.a.w)
  const sn = sin(p.a.w)
  const x = gx * cs + gy * sn
  const y = gy * cs - gx * sn - GRIP
  let red = 0
  let green = 0
  let blue = 0
  let alpha = 0
  const paint = (r: number, g: number, b: number, a: number) => {
    red = mix(red, r, a)
    green = mix(green, g, a)
    blue = mix(blue, b, a)
    alpha = mix(alpha, 1, a)
  }
  paint(0.6, 0.55, 0.49, cover(stick(x, y, 0, 8, 0, 2 - GRIP, 1.1)))
  const hx = x - 5
  const hy = y - 2 + GRIP
  paint(0.6, 0.55, 0.49, cover(max(abs(sqrt(hx * hx + hy * hy) - 5) - 1.5, hy)))
  const wide = WIDE * max(0.12, open)
  const tall = TALL * (1.25 - 0.25 * open)
  paint(0.6, 0.55, 0.49, cover(stick(x, y, 0, tall - 2, 0, tall + 5, 1.2)))
  const ex = x / wide
  const ey = y / tall
  const far = sqrt(ex * ex + ey * ey)
  // Four panels; the rim hangs in an arc between the ribs.
  const across = clamp(ex / sqrt(max(0.02, 1 - min(0.98, ey * ey))), -0.999, 0.999)
  const panel = (across + 1) * 2
  const arc = 5.5 * sin(fract((clamp(ex, -0.999, 0.999) + 1) * 2) * 3.14159)
  const cloth = max((far - 1) * min(wide, tall), (arc - y) * 0.85)
  const isLit = floor(panel) % 2 < 0.5
  const rib = smoothstep(0.045, 0.02, min(fract(panel), 1 - fract(panel)))
  const shade = 1 - 0.12 * smoothstep(-0.2, 1, ex) - 0.1 * rib
  paint((isLit ? 0.87 : 0.95) * shade, (isLit ? 0.49 : 0.91) * shade, (isLit ? 0.36 : 0.85) * shade, cover(cloth))
  const seen = smoothstep(0.03, 0.25, open)
  return vec4(red * seen, green * seen, blue * seen, alpha * seen)
})

/** Droplets: thrown up where rain lands, by the boat, by the pointer, and off the umbrella's rim. */
const drops = shapes({ count: 1, instances: NEAR * 3 + 64, cover: 0.03, draw: 'points' }, (_v, k) => {
  let x = 0
  let y = -99
  let big = 0
  let fade = 0
  const s = k + 1
  const way = hash(s) * 2 - 1
  if (k < NEAR * 3) {
    const i = floor(k / 3)
    const now = lands(i, time)
    const t = fract(now) * period(i)
    const at = landX(i, floor(now))
    const roof = roofOver(at)
    const from = roof > 0 ? roof : poolLevel()
    x = at + (from - poolLevel()) * SLANT + way * (26 + 34 * hash(s + 9)) * t
    y = from + (55 + 50 * hash(s + 5)) * t - 520 * t * t
    big = 1.5 + 0.9 * hash(s + 2)
    fade = t < 0.24 ? 0.75 : 0
  } else if (k < NEAR * 3 + 34) {
    const g = things.at(vec2(4, 0))
    const t = g.y
    x = g.z + way * 20 + way * (60 + 130 * g.w * hash(s + 7)) * t
    y = g.x + (90 + 330 * g.w * hash(s + 5)) * t - 560 * t * t
    big = 1.8 + 2.6 * hash(s + 2)
    fade = t < 1.4 ? 0.85 : 0
  } else if (k < NEAR * 3 + 48) {
    const m0 = things.at(vec2(5, 0))
    const m1 = things.at(vec2(6, 0))
    const t = fract(time * 2.7 + hash(s)) * 0.37
    x = m0.x + sign(m1.x) * (6 + (30 + 100 * hash(s + 3)) * t)
    y = poolLevel() + 3 + (70 + 90 * hash(s + 5)) * t - 520 * t * t
    big = 1.6 + 1.8 * hash(s + 2)
    fade = m1.z * smoothstep(200, 700, abs(m1.x)) * 0.8
  } else {
    const u = things.at(vec2(2, 0))
    const t = fract(time * 1.9 + hash(s)) * 0.53
    const rim = k % 4 < 1 ? -1 : k % 4 < 2 ? -0.5 : k % 4 < 3 ? 0.5 : 1
    // The rim goes round with the lean.
    x = u.x + rim * WIDE * u.z + GRIP * sin(u.w) * -1
    y = u.y - GRIP + GRIP * cos(u.w) + rim * WIDE * sin(u.w) - 1 - 520 * t * t
    big = 2 + hash(s + 2)
    fade = u.z > 0.6 && cos(u.w) > 0.6 ? 0.7 : 0
  }
  return {
    at: spot(left() + x, top() + y),
    size: clamp(big / px, 1, 20),
    a: vec4(fade, 0, 0, 0),
    hide: !isPlaced() || fade < 0.02 || y < surfaceAt(x) - 1,
  }
}, p => {
  const cx = p.coord.x - 0.5
  const cy = p.coord.y - 0.5
  const a = p.a.x * smoothstep(0.5, 0.34, sqrt(cx * cx + cy * cy))
  return tint(0.7, 0.82, 0.9, a)
})

/** Plain ground over all below the pool: the app covers most of it, but not all. */
const cellar = shapes({ count: 4, cover: 0.3, draw: 'strip' }, v => ({
  hide: !isPlaced(),
  at: spot((v % 2) * size.x, floor(v / 2) * top()),
}), () => vec4(0.098, 0.098, 0.098, 1))

export default shader({
  fps: 30,
  passes: [things, water, ground, rain, umbrella, boat, front, drops, cellar],
})
