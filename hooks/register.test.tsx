import { expect, mock, test } from 'claude-code/testing'

const backdrop = {
  plugin: 'live-sky',
  surface: 'desktop',
  component: 'Backdrop',
  requestId: 'b',
  props: { scene: 'snow', plugin: 'live-sky', glass: false },
} as const

test('the snow is drawn with no glass, whatever an earlier version kept', async ($, on) => {
  const themes: unknown[] = []
  mock.store(on, { mode: 'snow', style: 'blocks', place: { name: 'Busan', lat: 35.18, lon: 129.08 } })
  on('command.register', () => ({ value: { command: 'snow' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(JSON.stringify(themes)).toMatch(/"glass":false/)

  const ui = await $.ui.mount(backdrop)
  expect(JSON.stringify(await ui.find({ type: 'Shader' }))).toMatch(/snow\.ts/)
  expect(JSON.stringify(await ui.find({ type: 'Svg' }))).toMatch(/@keyframes k6/)
  await ui.unmount()
})

test('turned off, it stays off in the next session', async ($, on) => {
  const themes: unknown[] = []
  mock.store(on, { isHidden: true })
  on('command.register', () => ({ value: { command: 'snow' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(themes.length).toBe(0)
})

test('the rain, once chosen, is what the next session draws', async ($, on) => {
  const themes: unknown[] = []
  mock.store(on, { mode: 'rain' })
  on('command.register', () => ({ value: { command: 'rain' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(JSON.stringify(themes)).toMatch(/"scene":"rain"/)

  const ui = await $.ui.mount({ ...backdrop, props: { ...backdrop.props, scene: 'rain' } })
  expect(JSON.stringify(await ui.find({ type: 'Shader' }))).toMatch(/rain\.ts/)
  await ui.unmount()
})

test('the weather is followed: it shows what falls, rests when nothing does, and keeps on when offline', async ($, on) => {
  const looks: string[] = []
  let code: number | null = 73
  let asked = 0
  // Nothing chosen but by an earlier version, so the weather leads.
  mock.store(on, { weather: 'rain' })
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 27, 10, 0) })
  on('command.register', () => ({ value: { command: 'weather' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    looks.push(/"scene":"(\w+)"/.exec(JSON.stringify(e))?.[1] ?? '?')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('theme.clear', () => {
    looks.push('none')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('http.fetch', () => {
    asked += 1
    const text = JSON.stringify({ current: { temperature_2m: -2.4, weather_code: code ?? 0 } })
    return { value: { status: code === null ? 500 : 200, ok: code !== null, headers: {}, text } }
  })
  on('ui.log', () => ({ value: undefined }))

  const later = async (next: number | null) => {
    code = next
    await clock.advance(10 * 60_000)
    await clock.settle()
  }
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(looks).toEqual(['snow'])
  await later(75)
  expect(looks).toEqual(['snow'])
  await later(61)
  expect(looks).toEqual(['snow', 'rain'])
  await later(null)
  expect(looks).toEqual(['snow', 'rain'])
  await later(1)
  expect(looks).toEqual(['snow', 'rain', 'none'])
  await later(3)
  expect(looks).toEqual(['snow', 'rain', 'none'])
  expect(asked).toBe(6)
})

test('/weather with a place turns it on there, and says what it does', async ($, on) => {
  const urls: string[] = []
  mock.store(on)
  mock.clock(on, { now: Date.UTC(2026, 11, 27, 10, 0) })
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'b' } }))
  on('theme.clear', () => ({ value: { isDrawn: true, requestId: 'b' } }))
  on('http.fetch', (_, e) => {
    urls.push(e.url)
    const text = JSON.stringify({ current: { temperature_2m: 8.2, weather_code: urls.length > 1 ? 1 : 63 } })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  const run = async (args: string) => {
    const input = { command: 'weather', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }
    return JSON.stringify(await $.command.run(input as Parameters<typeof $.command.run>[0]))
  }
  expect(await run('부산')).toMatch(/Busan · rain 8°C → Rain is on/)
  expect(urls[0]).toMatch(/latitude=35\.18&longitude=129\.08/)
  expect(await run('제주')).toMatch(/Jeju · mostly clear 8°C → nothing to show/)
  expect(await run('off')).toMatch(/Backdrop off/)
})

test('a command alone turns its own on, and off when it is on already', async ($, on) => {
  const looks: string[] = []
  mock.store(on, { isHidden: true })
  mock.clock(on, { now: Date.UTC(2026, 11, 27, 10, 0) })
  on('command.register', () => ({ value: { command: 'snow' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    looks.push(/"scene":"(\w+)"/.exec(JSON.stringify(e))?.[1] ?? '?')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('theme.clear', () => {
    looks.push('none')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('http.fetch', () => {
    const text = JSON.stringify({ current: { temperature_2m: 3, weather_code: 0 } })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  const run = async (command: string, args = '') => {
    const input = { command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }
    return JSON.stringify(await $.command.run(input as Parameters<typeof $.command.run>[0]))
  }
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await run('snow')
  await run('snow')
  await run('snow')
  await run('rain')
  await run('rain', 'on')
  await run('rain')
  expect(looks).toEqual(['snow', 'none', 'snow', 'rain', 'none'])
  // Clear outside: on, though nothing shows, so the second one turns it off.
  expect(await run('weather')).toMatch(/nothing to show/)
  expect(await run('weather')).toMatch(/Backdrop off/)
})

test('/weather with an English city looks it up, and takes the biggest of that name', async ($, on) => {
  const urls: string[] = []
  mock.store(on)
  mock.clock(on, { now: Date.UTC(2026, 11, 27, 10, 0) })
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'b' } }))
  on('theme.clear', () => ({ value: { isDrawn: true, requestId: 'b' } }))
  on('http.fetch', (_, e) => {
    urls.push(e.url)
    const hits = [
      { name: 'London', country: 'Canada', latitude: 42.98339, longitude: -81.23304, population: 422324 },
      { name: 'London', country: 'United Kingdom', latitude: 51.50853, longitude: -0.12574, population: 8961989 },
    ]
    const results = e.url.includes('zzqqxx') ? undefined : hits
    const text = JSON.stringify(
      e.url.includes('geocoding') ? { results } : { current: { temperature_2m: 6, weather_code: 61 } },
    )
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  const run = async (args: string) => {
    const input = { command: 'weather', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }
    return JSON.stringify(await $.command.run(input as Parameters<typeof $.command.run>[0]))
  }
  expect(await run('London')).toMatch(/London, United Kingdom · rain 6°C → Rain is on/)
  expect(urls[1]).toMatch(/latitude=51\.51&longitude=-0\.13/)
  expect(await run('zzqqxx')).toMatch(/Couldn't find 'zzqqxx'/)
})

for (const scene of ['snow-simple', 'rain-simple'] as const) {
  test(`/${scene} draws its own shader, takes no pointer, and turns off again`, async ($, on) => {
    const looks: string[] = []
    mock.store(on, { isHidden: true })
    on('command.register', () => ({ value: { command: scene } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('theme.set', (_, e) => {
      looks.push(/"scene":"([\w-]+)"/.exec(JSON.stringify(e))?.[1] ?? '?')
      return { value: { isDrawn: true, requestId: 'b' } }
    })
    on('theme.clear', () => {
      looks.push('none')
      return { value: { isDrawn: true, requestId: 'b' } }
    })
    const run = async (command: string) => {
      const input = { command, args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }
      return JSON.stringify(await $.command.run(input as Parameters<typeof $.command.run>[0]))
    }
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await run(scene.startsWith('snow') ? 'snow' : 'rain')
    expect(await run(scene)).toMatch(/Simple (snow|rain) is on/)
    const ui = await $.ui.mount({ ...backdrop, props: { ...backdrop.props, scene } })
    expect(JSON.stringify(await ui.find({ type: 'Shader' }))).toMatch(new RegExp(`${scene}\\.ts`))
    await ui.unmount()
    expect(await run(scene)).toMatch(/Backdrop off/)
    expect(looks.slice(1)).toEqual([scene, 'none'])
  })
}

test('/weather-simple follows the weather with the plain scenes, here and in the next session', async ($, on) => {
  const looks: string[] = []
  let code = 73
  mock.store(on, { isHidden: true })
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 27, 10, 0) })
  on('command.register', () => ({ value: { command: 'weather-simple' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    looks.push(/"scene":"([\w-]+)"/.exec(JSON.stringify(e))?.[1] ?? '?')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('theme.clear', () => {
    looks.push('none')
    return { value: { isDrawn: true, requestId: 'b' } }
  })
  on('http.fetch', () => {
    const text = JSON.stringify({ current: { temperature_2m: -2, weather_code: code } })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  const run = async (command: string, args = '') => {
    const input = { command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }
    return JSON.stringify(await $.command.run(input as Parameters<typeof $.command.run>[0]))
  }
  const start = () => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const later = async (next: number) => {
    code = next
    await clock.advance(10 * 60_000)
    await clock.settle()
  }
  await start()
  expect(await run('weather-simple')).toMatch(/Seoul · snow -2°C → Simple snow is on/)
  await start()
  await clock.settle()
  expect(looks).toEqual(['snow-simple'])
  await later(61)
  await later(1)
  expect(looks).toEqual(['snow-simple', 'rain-simple', 'none'])
  await later(73)
  // The other one takes over at once, and only its own command turns it off.
  expect(await run('weather')).toMatch(/→ Snow is on/)
  expect(looks.slice(3)).toEqual(['snow-simple', 'snow'])
  expect(await run('weather-simple')).toMatch(/Simple snow is on/)
  expect(await run('weather-simple')).toMatch(/Backdrop off. Type \/weather-simple again/)
})
