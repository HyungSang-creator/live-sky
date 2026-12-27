import {
  abs, buffer, clamp, composer, cos, dt, exp, first, floor, fract, max, min, mix, picture, pointers,
  px, shader, shapes, sign, sin, size, smoothstep, sqrt, time, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// Snow over the whole width at the height of the message box's top edge, worked out and drawn on
// the GPU. Lengths are in points, x from the snow's left end and y up from that edge.

const BALLS = 6
const COLUMNS = 512
const SMALLEST = 5.5
const BIGGEST = 29
/** Snow a sweep leaves behind. */
const DUST = 1.2
/** How far the snow runs on past the sides, so no end of it shows. */
const PAST = 16
/** A landing faster than this breaks a ball: a drop of about 90 points. */
const BREAKS = 480
const SLIDE = 0.4
const DEEPEST = 84
/** How much of its speed a landing ball hops back up with. */
const HOP = 0.34

/**
 * Whether the app has said where the box is. It tells neither that nor the pointer while it asks
 * the person something (a permission, a question, its rating row); a start then shows no snow yet.
 */
const isPlaced = () => composer.z - composer.x > 0.02

// The box is in the middle of the chat, so the nearer side of the window says how wide the chat
// is: what is beyond that lies behind a sidebar, where a ball would be lost.
const middle = () => ((composer.x + composer.z) / 2) * size.x
const half = () => max(60, min(middle(), size.x - middle())) + PAST
const left = () => middle() - half()
const top = () => composer.w * size.y
const width = () => half() * 2
const step = () => min(dt, 0.05)
const hash = (n: number) => fract(sin(n * 12.9898 + 4.1414) * 43758.5453)
const hash2 = (x: number, y: number) => fract(sin(x * 12.9898 + y * 78.233) * 43758.5453)

/** Whether there is snow to stand on at `x`. */
const isOn = (x: number) => x > -3 && x < width() + 3
/** The deepest snow falling alone gets, here and there. */
const roof = (x: number) =>
  42 + 5 * sin(x * 0.0173 + 0.6) + 3.4 * sin(x * 0.041 + 2) + 3 * sin(x * 0.0071 + 4)

/*
 * State, a column a ball:
 *   row 0: x, y, radius (0: none), the ball it rests on (-1: none)
 *   row 1: speed across, speed up, look, tilt
 *   row 2: turn, kind (0 ball, 1 body, 2 head of two, 3 head of three), level,
 *          1 with a ball on it, 2 with a head on it
 *   row 3: 0: held ball, burst age, burst x, burst snow; 1: burst foot, burst height, seed, 0;
 *          2: the swept stretch's ends, 1 while sweeping, 0
 */
const balls: Buffer = buffer({ size: [8, 4], float: 32, filter: 'nearest' }, p => {
  const col = floor(p.cell.x)
  const row = floor(p.cell.y)
  if (first) {
    if (row === 0) return vec4(0, 0, 0, -1)
    if (row === 3 && col === 0) return vec4(-1, 99, 0, 0)
    return vec4(0, 0, 0, 0)
  }
  const h = step()
  const W = width()
  const x = [0, 0, 0, 0, 0, 0]
  const y = [0, 0, 0, 0, 0, 0]
  const r = [0, 0, 0, 0, 0, 0]
  const on = [-1, -1, -1, -1, -1, -1]
  const vx = [0, 0, 0, 0, 0, 0]
  const vy = [0, 0, 0, 0, 0, 0]
  const look = [0, 0, 0, 0, 0, 0]
  const tilt = [0, 0, 0, 0, 0, 0]
  const turn = [0, 0, 0, 0, 0, 0]
  const wasHead = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < BALLS; i++) {
    const a = balls.at(vec2(i, 0))
    const b = balls.at(vec2(i, 1))
    const c = balls.at(vec2(i, 2))
    x[i] = a.x
    y[i] = a.y
    r[i] = a.z
    on[i] = a.w
    vx[i] = b.x
    vy[i] = b.y
    look[i] = b.z
    tilt[i] = b.w
    turn[i] = c.x
    wasHead[i] = c.y > 1.5 && a.w >= 0 ? 1 : 0
  }
  const g = balls.at(vec2(0, 3))
  const g1 = balls.at(vec2(1, 3))
  let held = g.x
  let age = min(99, g.y + h)
  let burstX = g.z
  let burstSnow = g.w
  let burstFoot = g1.x
  let burstTall = g1.y
  let seed = g1.z

  // The pointer: where it is, whether it presses, whether that began just now.
  let mx = 0
  let my = 0
  let isDown = 0
  let isNew = 0
  let eyeX = 0
  let eyeY = 0
  let isSeen = 0
  for (const q of pointers) {
    if (q.gone <= 0) {
      eyeX = q.at.x - left()
      eyeY = q.at.y - top()
      isSeen = 1
      if (q.down > 0.5) {
        mx = eyeX
        my = eyeY
        isDown = 1
        if (q.age <= 0) isNew = 1
      }
    }
  }

  let isTaken = 0
  let isBorn = 0
  // Take hold of the nearest ball, or start one where the snow is pressed.
  if (isNew > 0.5 && held < 0 && isPlaced()) {
    let near = 5
    for (let i = 0; i < BALLS; i++) {
      const ex = mx - x[i]!
      const ey = my - y[i]!
      const d = sqrt(ex * ex + ey * ey) - r[i]!
      if (r[i]! > 0 && d < near) {
        near = d
        held = i
      }
    }
    if (held < 0) {
      const deep = pileAt(mx)
      if (mx > 4 && mx < W - 4 && pileAt(mx) > 1.6 && my < deep + 10 && my > -5) {
        for (let i = 0; i < BALLS; i++) {
          if (held < 0 && r[i]! <= 0) held = i
        }
        if (held >= 0) isBorn = 1
      }
    }
    if (held >= 0) isTaken = 1
  }
  for (let i = 0; i < BALLS; i++) {
    if (isTaken > 0.5 && i === held) {
      on[i] = -1
      vx[i] = 0
      vy[i] = 0
      look[i] = 0
      tilt[i] = 0
      if (isBorn > 0.5) {
        x[i] = mx
        y[i] = 0
        r[i] = SMALLEST
        turn[i] = 0
      }
    }
  }

  // Which ball each tower stands on, how high in it each is, and how many it has.
  const root = [0, 1, 2, 3, 4, 5]
  const level = [0, 0, 0, 0, 0, 0]
  const count = [0, 0, 0, 0, 0, 0]
  const isUnder = [0, 0, 0, 0, 0, 0]
  const climb = () => {
    for (let i = 0; i < BALLS; i++) {
      isUnder[i] = 0
      count[i] = 0
    }
    for (let i = 0; i < BALLS; i++) {
      let at = i
      let high = 0
      for (let k = 0; k < 3; k++) {
        const below = on[at]!
        if (below >= 0) {
          at = below
          high += 1
        }
      }
      root[i] = at
      level[i] = high
      if (r[i]! > 0) {
        count[at] = count[at]! + 1
        if (on[i]! >= 0) isUnder[on[i]!] = 1
      }
    }
  }
  climb()

  let sweepA = 0
  let sweepB = 0
  let isSweeping = 0
  // The held ball, worked on as plain numbers and put back below.
  const at = clamp(held, 0, BALLS - 1)
  let hx = x[at]!
  let hy = y[at]!
  let hr = r[at]!
  let hv = vx[at]!
  let hu = vy[at]!
  let ht = turn[at]!
  let under = -1
  // What goes wrong this frame: a tower that comes down, up to two balls that break.
  let comesDown = -1
  let breaks = -1
  let breaksToo = -1
  const hand = held
  if (held >= 0 && isDown > 0.5) {
    // It is heavy: it trails the pointer on a spring, and keeps its speed when let go.
    const was = hx
    const size0 = hr
    const floorY = pileAt(hx) * 0.15 + size0 * 0.96
    // Down in the snow around it, or on the box: there it rolls. Above that it is carried.
    const side = size0 * 0.6 + 10
    const around = max(pileAt(hx - side), pileAt(hx + side))
    const isLow = isOn(hx) && hy > -size0 && my < max(floorY + size0 * 0.8, around + 3)
    hv = clamp(hv + ((mx - hx) * 170 - hv * 20) * h, -1500, 1500)
    hu = clamp(hu + (((isLow ? floorY : my) - hy) * 170 - hu * 20) * h, -1500, 1500)
    hx += hv * h
    hy += hu * h
    if (!isOn(hx) && hy < size0) {
      hy = size0
      hu = max(0, hu)
    }
    if (isOn(hx) && hy < floorY) {
      hy = isLow ? floorY : mix(hy, floorY, 0.6)
      hu = max(0, hu)
    }
    if (isLow && hy < floorY + size0 * 0.6) {
      ht -= (hx - was) / max(4, size0)
      // It takes up all the snow it rolled over since the last frame.
      isSweeping = 1
      sweepA = min(was, hx) - size0 * 0.6
      sweepB = max(was, hx) + size0 * 0.6
      let snow = 0
      for (let k = 0; k < 14; k++) snow += max(0, pileAt(mix(sweepA, sweepB, (k + 0.5) / 14)) - DUST)
      hr = min(BIGGEST, sqrt(size0 * size0 + ((snow / 14) * (sweepB - sweepA) * 0.4) / 3.1416))
    }
  } else if (held >= 0) {
    // Let go: above another ball it falls onto that, else down.
    let near = 999
    for (let i = 0; i < BALLS; i++) {
      const ex = abs(x[i]! - hx)
      const isOver = hy > y[i]! + r[i]! * 0.2 && ex < (r[i]! + hr) * 0.75
      if (r[i]! > 0 && i !== held && isUnder[i]! < 0.5 && level[i]! < 2.5 && root[i] !== held && abs(hv) < 260 && isOver && ex < near) {
        near = ex
        under = i
      }
    }
    hv = under >= 0 ? 0 : clamp(hv, -900, 900)
    hu = under >= 0 ? 0 : clamp(hu, -900, 700)
    held = -1
  }
  for (let i = 0; i < BALLS; i++) {
    if (i === hand) {
      x[i] = hx
      y[i] = hy
      r[i] = hr
      vx[i] = hv
      vy[i] = hu
      turn[i] = ht
      if (under >= 0) on[i] = under
    }
  }
  climb()
  const grip = held

  // What stands free falls, hops a little, and comes to rest; two bases never share a place.
  for (let i = 0; i < BALLS; i++) {
    if (r[i]! > 0 && on[i]! < 0 && i !== grip) {
      const was = y[i]!
      vy[i] = vy[i]! - 1300 * h
      y[i] = y[i]! + vy[i]! * h
      if (isOn(x[i]!)) {
        // It sinks in where it lands and stays there: new snow piles up round it, and lifts it
        // only when it is all but buried. A tower may go deeper, as its head is still seen.
        const deep = pileAt(x[i]!)
        const rest = max(min(was, deep * 0.35 + r[i]! * 0.96), r[i]! * 0.96)
        const base = max(rest, deep - r[i]! * (count[i]! > 1.5 ? 0.85 : 0.6))
        if (y[i]! <= base) {
          const hit = vy[i]!
          if (hit < -BREAKS) {
            if (count[i]! > 1.5) comesDown = i
            else breaks = i
          }
          y[i] = hit < -120 ? base : min(base, max(rest, was + 40 * h))
          vy[i] = hit < -120 ? hit * -HOP : 0
          vx[i] = vx[i]! * exp(-(1.6 + 0.12 * pileAt(x[i]!)) * h)
        }
      } else if (y[i]! <= r[i]!) {
        // Thrown out past the sides it is gone.
        y[i] = r[i]!
        if (count[i]! > 1.5) comesDown = i
        else breaks = i
      }
      if (abs(vx[i]!) < 3) vx[i] = 0
      let push = 0
      for (let j = 0; j < BALLS; j++) {
        if (j !== i && r[j]! > 0 && on[j]! < 0 && j !== grip) {
          const gap = r[i]! + r[j]! - abs(x[i]! - x[j]!)
          if (gap > 0 && abs(y[i]! - y[j]!) < r[i]! + r[j]!) push += (x[i]! >= x[j]! ? 1 : -1) * gap
        }
      }
      const move = vx[i]! * h + push * min(0.3, h * 8)
      x[i] = x[i]! + move
      if (count[i]! < 1.5) turn[i] = turn[i]! - move / max(4, r[i]!)
    }
  }
  for (let k = 1; k < 4; k++) {
    for (let i = 0; i < BALLS; i++) {
      if (r[i]! > 0 && on[i]! >= 0 && level[i] === k) {
        const b = on[i]!
        const seat = y[b]! + (r[b]! + r[i]!) * 0.84
        // One set down on another; not one that rides along on a tower being carried or dropped.
        const isFalling = y[i]! > seat + 0.5 && root[i] !== grip && vy[b]! === 0
        x[i] = mix(x[i]!, x[b]!, 1 - exp(-22 * h))
        vy[i] = vy[i]! - 1300 * h
        y[i] = y[i]! + vy[i]! * h
        if (y[i]! <= seat) {
          if (isFalling && vy[i]! < -BREAKS) {
            // Dropped from too high, it breaks, and breaks the head it hits.
            breaks = i
            if (k > 1) breaksToo = b
          } else if (k > 2 || r[i]! > r[b]! * 1.35) comesDown = root[i]!
          y[i] = seat
          vy[i] = isFalling && vy[i]! < -120 ? vy[i]! * -HOP : 0
        }
        turn[i] = turn[i]! * exp(-10 * h)
        // It watches the pointer, wherever in the window that is.
        const ex = eyeX - x[i]!
        const ey = eyeY - y[i]!
        const far = max(sqrt(ex * ex + ey * ey), r[i]! * 2)
        look[i] = mix(look[i]!, isSeen > 0.5 ? ex / far : 0, 1 - exp(-9 * h))
        tilt[i] = mix(tilt[i]!, isSeen > 0.5 ? ey / far : 0, 1 - exp(-9 * h))
      }
    }
  }

  // What broke or came down turns to loose snow.
  if (comesDown >= 0 || breaks >= 0) {
    const one = comesDown >= 0 ? comesDown : breaks
    age = 0
    seed = fract(time * 0.731) * 97
    burstX = x[one]!
    burstFoot = y[one]! - r[one]!
    burstTall = r[one]! * 2
    burstSnow = 0
  }
  for (let i = 0; i < BALLS; i++) {
    const isGone = comesDown >= 0 ? root[i] === comesDown : i === breaks || i === breaksToo
    if (isGone && r[i]! > 0) {
      burstSnow += isOn(x[i]!) ? 3.1416 * r[i]! * r[i]! * (comesDown >= 0 ? 1 : 0.6) : 0
      burstTall = max(burstTall, y[i]! + r[i]! - burstFoot)
      r[i] = 0
    }
  }
  for (let i = 0; i < BALLS; i++) if (r[i]! <= 0) on[i] = -1
  climb()

  const i = min(col, BALLS - 1)
  if (row === 0) return vec4(x[i]!, y[i]!, r[i]!, on[i]!)
  if (row === 1) return vec4(vx[i]!, vy[i]!, look[i]!, tilt[i]!)
  if (row === 2) {
    let kind = 0
    // Dressed once it has settled, and from then on however it is shaken, until it comes off.
    const isHead = r[i]! > 0 && on[i]! >= 0 && isUnder[i]! < 0.5 && (abs(vy[i]!) < 1 || wasHead[i]! > 0.5)
    if (isHead) kind = level[i]! > 1.5 ? 3 : 2
    let top = isUnder[i]!
    for (let j = 0; j < BALLS; j++) {
      if (r[j]! > 0 && on[j] === i && isUnder[j]! < 0.5 && (abs(vy[j]!) < 1 || wasHead[j]! > 0.5)) top = 2
    }
    return vec4(turn[i]!, kind, level[i]!, top)
  }
  if (col === 0) return vec4(held, age, burstX, burstSnow)
  if (col === 1) return vec4(burstFoot, burstTall, seed, 0)
  return vec4(sweepA, sweepB, isSweeping, 0)
})

/** The pile: how deep the snow lies, column by column. */
const pile: Buffer = buffer({ size: [COLUMNS, 1], float: 32, filter: 'nearest' }, p => {
  const h = step()
  const W = width()
  const c = floor(p.cell.x)
  const x = ((c + 0.5) / COLUMNS) * W
  // Some lies there from the start, so it needn't be waited for.
  if (!isPlaced()) return vec4(first ? -1 : pile.at(vec2(c, 0)).x, 0, 0, 0)
  if (first || pile.at(vec2(c, 0)).x < 0) return vec4(roof(x) * 0.45, 0, 0, 0)
  let deep = pile.at(vec2(c, 0)).x

  // It settles: a sharp step rounds off by itself.
  const level = (pile.at(vec2(max(0, c - 1), 0)).x + pile.at(vec2(min(COLUMNS - 1, c + 1), 0)).x) / 2
  deep += (level - deep) * clamp((abs(level - deep) - 0.12) * 1.5, 0, 0.45)

  const full = roof(x)
  if (deep < full) deep = min(full, deep + 0.56 * h * (full / 42) * min(1, 0.15 + (1.4 * (full - deep)) / full))

  const sweep = balls.at(vec2(2, 3))
  if (sweep.z > 0.5) {
    const out = max(sweep.x - x, x - sweep.y)
    deep = min(deep, mix(DUST, max(DUST, deep), smoothstep(0, 9, out)))
  }

  // What a snowman was made of slides down into an uneven mound.
  const g = balls.at(vec2(0, 3))
  const seed = balls.at(vec2(1, 3)).z
  if (g.y < SLIDE) {
    const at = clamp(g.z, 70, max(70, W - 70))
    const heap = (share: number, off: number, wide: number) => {
      const d = (x - at - off) / wide
      return (share * exp(-0.5 * d * d)) / (wide * 2.507)
    }
    const more = heap(0.5, 0, 38) + heap(0.26, -34 - 30 * hash(seed), 26) + heap(0.24, 32 + 34 * hash(seed + 3), 30)
    deep += g.w * 0.85 * more * (h / SLIDE)
  }
  return vec4(clamp(deep, 0, DEEPEST), 0, 0, 0)
})

/** How deep the snow lies at `x`. */
function pileAt(x: number): number {
  const u = clamp((x / width()) * COLUMNS - 0.5, 0, COLUMNS - 1)
  const c = floor(u)
  return mix(pile.at(vec2(c, 0)).x, pile.at(vec2(min(COLUMNS - 1, c + 1), 0)).x, u - c)
}

const cover = (d: number) => clamp(0.5 - d / px, 0, 1)
/** Distance to a stick from a to b, `ra` thick at a and `rb` at b. */
const stick = (x: number, y: number, ax: number, ay: number, bx: number, by: number, ra: number, rb: number) => {
  const ex = bx - ax
  const ey = by - ay
  const t = clamp(((x - ax) * ex + (y - ay) * ey) / max(0.01, ex * ex + ey * ey), 0, 1)
  const dx = x - ax - ex * t
  const dy = y - ay - ey * t
  return sqrt(dx * dx + dy * dy) - mix(ra, rb, t)
}
const plate = (x: number, y: number, w: number, h: number, round: number) => {
  const dx = max(abs(x) - w + round, 0)
  const dy = max(abs(y) - h + round, 0)
  return sqrt(dx * dx + dy * dy) - round
}
/** Slow unevenness, 0 to 1. */
const cloud = (x: number, y: number) => {
  const cx = floor(x)
  const cy = floor(y)
  const tx = smoothstep(0, 1, x - cx)
  const ty = smoothstep(0, 1, y - cy)
  return mix(
    mix(hash2(cx, cy), hash2(cx + 1, cy), tx),
    mix(hash2(cx, cy + 1), hash2(cx + 1, cy + 1), tx),
    ty,
  )
}

const spot = (x: number, y: number) => vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1)
/** Snow's two whites, mixed in coarse specks: more of one here, of the other there. */
const whiteAt = (x: number, y: number) => {
  const n = 0.7 * cloud(x * 0.017 + 5, y * 0.05 + 3) + 0.3 * cloud(x * 0.06, y * 0.09 + 9)
  const speck = 0.6 * hash2(floor(x * 1.25), floor(y * 1.25)) + 0.4 * hash2(floor(x * 0.7) + 31, floor(y * 0.7))
  return mix(0.87, 0.91, smoothstep(-0.05, 0.05, smoothstep(0.16, 0.8, n) - 0.16 - speck * 0.68))
}

const ground = picture(() => vec4(0.098, 0.098, 0.098, 1))

/** Each ball in a square of its own, wherever it is carried; the lower ones of a tower first. */
const figures = shapes({ count: 4, instances: BALLS * 4, cover: 0.12, draw: 'strip' }, (v, n) => {
  const i = n % BALLS
  const a = balls.at(vec2(i, 0))
  const c = balls.at(vec2(i, 2))
  const reach = a.z * 1.75 + 2
  return {
    at: spot(left() + a.x + ((v % 2) * 2 - 1) * reach, top() + a.y + (floor(v / 2) * 2 - 1) * reach),
    a: vec4(i, a.x, a.y, a.z),
    hide: !isPlaced() || a.z <= 0 || c.z !== floor(n / BALLS),
  }
}, p => {
  let red = 0
  let green = 0
  let blue = 0
  let alpha = 0
  const paint = (cr: number, cg: number, cb: number, a: number) => {
    red = mix(red, cr, a)
    green = mix(green, cg, a)
    blue = mix(blue, cb, a)
    alpha = mix(alpha, 1, a)
  }
  const i = floor(p.a.x + 0.5)
  const s = max(1, p.a.w)
  const dx = p.point.x - left() - p.a.y
  const dy = p.point.y - top() - p.a.z
  const c = balls.at(vec2(i, 2))
  const hx = dx / s
  const hy = dy / s

  // Twig arms, behind the ball right under a head.
  if (c.w > 1.5) {
    const ax = abs(hx)
    const arm = min(
      stick(ax, hy, 0.85, 0.12, 1.5, 0.5, 1.1 / s, 0.8 / s),
      min(
        stick(ax, hy, 1.28, 0.37, 1.32, 0.68, 0.8 / s, 0.6 / s),
        stick(ax, hy, 1.36, 0.42, 1.62, 0.4, 0.8 / s, 0.6 / s),
      ),
    )
    paint(0.345, 0.335, 0.31, cover(arm * s))
  }

  // Slightly uneven, and it turns as it rolls.
  const long = max(0.01, sqrt(dx * dx + dy * dy))
  const cs = cos(c.x)
  const sn = sin(c.x)
  const ux = (dx * cs + dy * sn) / long
  const uy = (dy * cs - dx * sn) / long
  const lump = 0.022 * (ux * ux - uy * uy) + 0.02 * ux * (4 * ux * ux - 3) + 0.012 * uy
  const body = cover(long - s * (1 + lump))
  let light = whiteAt(ux * long * 1.4 + 90 + i * 70, uy * long * 1.4 + 60) * (1 - 0.05 * smoothstep(0.35, 1.05, hx * 0.55 - hy * 0.8))
  // The ball resting on this one throws a little shade.
  if (c.w > 0.5) light *= 1 - 0.1 * smoothstep(0.55, 0.95, hy)
  paint(light, light, light * 0.992, body)

  if (c.y > 1.5) {
    const V = balls.at(vec2(i, 1))
    if (c.y > 2.5) {
      const slip = hx - 0.42 + (hy + 0.7) * 0.16
      paint(0.765, 0.385, 0.25, cover(plate(slip, hy + 1.1 + (hx - 0.4) * 0.14, 0.2, 0.42, 0.05) * s))
      const bend = hy + 0.74 - 0.14 * hx * hx
      const fold = 1 - 0.1 * smoothstep(0.02, 0.16, -bend)
      paint(0.851 * fold, 0.467 * fold, 0.341 * fold, cover(plate(hx, bend, 0.84, 0.17, 0.12) * s))
    }
    const fx = hx - V.z * 0.34
    const fy = hy - V.w * 0.2
    const ex = abs(fx) - 0.27
    const ey = fy - 0.2
    paint(0.188, 0.188, 0.18, cover((sqrt(ex * ex + ey * ey) - 0.085) * s))
    // The carrot points where it looks.
    const nx = V.z * 0.5 + 0.1 * (V.z >= 0 ? 1 : -1)
    const ny = V.w * 0.22 - 0.09
    paint(0.851, 0.467, 0.341, cover(stick(fx, fy, 0, -0.06, nx, ny, 0.115, 0.025) * s))
  }
  return vec4(red, green, blue, alpha)
})

/** The pile, in front of what stands in it. */
const drift = shapes({ count: 4, cover: 0.14, draw: 'strip' }, v => ({
  hide: !isPlaced(),
  at: spot((v % 2) * size.x, top() - 2 + floor(v / 2) * (DEEPEST + 5)),
}), p => {
  const x = p.point.x - left()
  const y = p.point.y - top()
  const deep = pileAt(x)
  const slope = (pileAt(x + 1.5) - pileAt(x - 1.5)) / 3
  const over = (y - deep) / sqrt(1 + slope * slope)
  const white = whiteAt(x, y) * (1 - 0.03 * smoothstep(0.2, 1.4, slope * -1))
  const a = cover(over) * smoothstep(0, 0.4, deep)
  return vec4(white * a, white * a, white * 0.992 * a, a)
})

/** Flecks on the wind: far ones small, dim and slow. */
const flecks = shapes(
  { count: 1, instances: 110, cover: 0.02, draw: 'points' },
  (_v, i) => {
    const near = hash(i + 1)
    const tall = size.y + 40
    const y = size.y + 20 - ((hash(i + 200) * tall + time * (16 + near * 26)) % tall)
    const x = hash(i + 400) * (size.x + 60) - 30 + sin(time * (0.25 + 0.3 * hash(i + 600)) + i) * (10 + 16 * near)
    return { at: spot(x, y), size: clamp((1.7 + near * 2.2) / px, 1, 16), a: vec4(0.3 + near * 0.5, i, 0, 0) }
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

/** Bits flying from a snowman that fell apart, and powder kicked up behind a rolling ball. */
const spray = shapes(
  { count: 1, instances: 56, cover: 0.03, draw: 'points' },
  (_v, i) => {
    const g = balls.at(vec2(0, 3))
    const g1 = balls.at(vec2(1, 3))
    const big = 1.6 + 3 * hash(i + 11)
    let x = 0
    let y = -99
    let fade = 0
    if (i < 40) {
      const t = g.y
      const s = i + g1.z
      const way = hash(s) * 2 - 1
      x = g.z + way * 22 + (way * 70 + (hash(s + 70) - 0.5) * 90) * t
      y = g1.x + hash(s + 140) * g1.y + (30 + 150 * hash(s + 210)) * t - 420 * t * t
      fade = t < 1.4 ? 1 : 0
    } else if (g.x >= 0 && balls.at(vec2(2, 3)).z > 0.5) {
      const b = balls.at(vec2(max(0, g.x), 0))
      const v = balls.at(vec2(max(0, g.x), 1)).x
      const t = fract(time * 2.6 + hash(i)) * 0.38
      x = b.x - sign(v) * (b.z * 0.7 + t * (50 + 90 * hash(i + 31)))
      y = b.y - b.z * 0.8 + (50 + 60 * hash(i + 61)) * t - 330 * t * t
      fade = smoothstep(50, 160, abs(v))
    }
    const isIn = x > 0 && x < width()
    return {
      at: spot(x + left(), y + top()),
      size: clamp(big / px, 1, 20),
      a: vec4(fade, 0, 0, 0),
      hide: !isPlaced() || fade < 0.02 || (isIn && y < pileAt(x)),
    }
  },
  q => {
    const cx = q.coord.x - 0.5
    const cy = q.coord.y - 0.5
    const a = q.a.x * smoothstep(0.5, 0.36, sqrt(cx * cx + cy * cy))
    return vec4(vec3(0.91 * a, 0.906 * a, 0.894 * a), a)
  },
)

/**
 * Plain ground over all below the box's top edge, from side to side and down to the bottom. The
 * app covers most of it but not all, and snow showing through the rest looks like a mistake.
 */
const cellar = shapes({ count: 4, cover: 0.3, draw: 'strip' }, v => ({
  hide: !isPlaced(),
  at: spot((v % 2) * size.x, floor(v / 2) * top()),
}), () => vec4(0.098, 0.098, 0.098, 1))

export default shader({ fps: 30, passes: [balls, pile, ground, figures, drift, flecks, spray, cellar] })
