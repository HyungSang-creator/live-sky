function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

const n = (value: number) => String(Math.round(value * 10) / 10)

/** Falling flecks alone, for where the GPU snow can't run. */
export function drawFlecks(W: number, H: number): string {
  const rand = random(23)
  const area = (W * H) / 1600000
  const css = [
    'path{fill:#8f8d86}rect{fill:#faf9f5}',
    '@media (prefers-color-scheme:dark){path{fill:#f0eee6}rect{fill:#191919}}',
  ]
  const groups: string[] = []
  const G = 7
  for (let g = 0; g < G; g++) {
    // Far flecks are small, faint and slow; near ones larger, brighter and quicker.
    const near = g / (G - 1)
    const speed = 20 + near * 22
    const legs = 8
    const legSteps = Math.round((H / speed / legs) * 24)
    const swing = 16 + rand() * 26
    const lean = rand() * Math.PI * 2
    const sway = (at: number) => Math.sin(lean + at * Math.PI * 4) * swing + Math.sin(at * Math.PI * 2) * 14
    const frames = Array.from({ length: legs * 3 + 1 }, (_, i) => {
      const at = i / (legs * 3)
      return `${n(at * 100)}%{transform:translate(${n(sway(at))}px,${n(H * at)}px)}`
    })
    css.push(
      `.g${g}{opacity:${(0.4 + near * 0.5).toFixed(2)};animation:k${g} ${n((legs * legSteps) / 24)}s steps(${Math.max(1, Math.round(legSteps / 3))}) infinite}`,
      `@keyframes k${g}{${frames.join('')}}`,
    )
    let d = ''
    const count = Math.round(20 * area)
    for (let i = 0; i < count; i++) {
      const x = rand() * (W + 80) - 40
      const y = rand() * H
      const size = 0.7 + near * 0.7 + rand() * 0.4
      const turn = rand() * Math.PI
      // An uneven, slightly long five-sided fleck.
      const points = Array.from({ length: 5 }, (_, k) => {
        const a = (k / 5) * Math.PI * 2
        const r = size * (0.75 + rand() * 0.5)
        const px = Math.cos(a) * r * 1.35
        const py = Math.sin(a) * r * 0.85
        return [px * Math.cos(turn) - py * Math.sin(turn), px * Math.sin(turn) + py * Math.cos(turn)] as const
      })
      for (const up of [0, H]) {
        d += points.map(([a, b], k) => `${k ? 'L' : 'M'}${n(x + a)} ${n(y - up + b)}`).join('') + 'Z'
      }
    }
    groups.push(`<path class="g${g}" d="${d}"/>`)
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><style>${css.join('')}</style><rect width="${W}" height="${H}"/>${groups.join('')}</svg>`
}

/** Falling streaks alone, for where the GPU rain can't run. */
export function drawStreaks(W: number, H: number): string {
  const rand = random(7)
  const groups: string[] = []
  for (let g = 0; g < 3; g++) {
    let d = ''
    for (let i = 0; i < Math.round((40 * W * H) / 1600000); i++) {
      const x = rand() * (W + 60)
      const y = rand() * H
      const long = 8 + g * 5
      for (const up of [0, H]) d += `M${n(x)} ${n(y - up)}l${n(long * -0.06)} ${long}`
    }
    groups.push(`<path class="r${g}" d="${d}"/>`)
  }
  const css = [
    'rect{fill:#191919}path{fill:none;stroke:#a9bfd3;stroke-width:1.2}',
    `@keyframes fall{to{transform:translate(${n(H * -0.06)}px,${H}px)}}`,
    ...[0, 1, 2].map(g => `.r${g}{opacity:${0.15 + g * 0.1};animation:fall ${n(H / (430 + g * 180))}s linear infinite}`),
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><style>${css.join('')}</style><rect width="${W}" height="${H}"/>${groups.join('')}</svg>`
}
