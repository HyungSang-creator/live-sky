import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Mode, Place, Reading, Weather } from '../types'
import { drawFlecks, drawStreaks } from './still'
import { CHECK_EVERY, describe, falling, findPlace, HOME, readWeather } from './weather'

const NAMES: Record<Weather, string> = { snow: 'Snow', rain: 'Rain' }

const isOn = atom({ plugin: 'live-sky', key: 'isOn' } as const, false)

/** What is drawn now; not known until something has been, as after a reload. */
let shown: Weather | null | undefined
/** What this session is set to, or null when off: `auto` is on even while it shows nothing. */
let active: Mode | null = null
let timer: { cancel: () => void } | null = null

async function show($: EngineInterface, scene: Weather | null): Promise<void> {
  if (scene === shown) return
  shown = scene
  if (scene) {
    // Both bring their own dark ground. Any glass has the app blur a band round the message box,
    // 6 points at the least whatever is asked for, and it drops a tint's alpha. With none it is
    // clean, and the app covers all below the box's top edge.
    await $.theme.set({ backdrop: { scene, glass: false }, overrideColorScheme: 'dark' })
  } else {
    // No backdrop at all, so there is nothing for the GPU to draw.
    await $.theme.clear()
  }
  await update($, isOn, () => scene !== null)
}

const getMode = async ($: EngineInterface): Promise<Mode> => {
  // Under `mode`, not the earlier `weather`: what was chosen before the weather led is let go.
  const kept = await $.store.get('mode')
  return kept === 'snow' || kept === 'rain' ? kept : 'auto'
}

/** Shows what falls outside now. When the weather can't be had, what is there stays. */
async function follow($: EngineInterface): Promise<{ place: Place; reading: Reading | null }> {
  const place = ((await $.store.get('place')) ?? HOME) as Place
  const reading = await readWeather($, place)
  // Something else may have been chosen while it was being asked, here or in another session.
  if (reading && (await getMode($)) === 'auto' && (await $.store.get('isHidden')) !== true) {
    await show($, falling(reading.code))
  }
  return { place, reading }
}

function watch($: EngineInterface): void {
  timer?.cancel()
  timer = $.clock.every(CHECK_EVERY, () => {
    void follow($).catch(error => $.ui.log(`live-sky: ${String(error)}`))
  })
}

function unwatch(): void {
  timer?.cancel()
  timer = null
}

async function hide($: EngineInterface, name: string): Promise<{ text: string }> {
  await $.store.set('isHidden', true)
  active = null
  unwatch()
  await show($, null)
  return { text: `Backdrop off. Type /${name} again to turn it back on.` }
}

async function choose($: EngineInterface, weather: Weather, args: string): Promise<{ text: string }> {
  const word = args.trim()
  if (word === 'off' || (word === '' && active === weather)) return hide($, weather)
  active = weather
  await $.store.set('isHidden', false)
  await $.store.set('mode', weather)
  unwatch()
  await show($, weather)
  return { text: `${NAMES[weather]} is on. Type /${weather} again to turn it off.` }
}

async function chooseAuto($: EngineInterface, args: string): Promise<{ text: string }> {
  const word = args.trim()
  if (word === 'off' || (word === '' && active === 'auto')) return hide($, 'weather')
  if (word !== '' && word !== 'on') {
    const found = await findPlace($, word).catch(() => null)
    if (!found) return { text: `Couldn't find '${word}'. Check the spelling or your connection, or try a bigger city nearby.` }
    await $.store.set('place', found)
  }
  await $.store.set('isHidden', false)
  await $.store.set('mode', 'auto')
  active = 'auto'
  watch($)
  const { place, reading } = await follow($)
  if (!reading) return { text: `Couldn't get the weather for ${place.name}. It will check again in 10 minutes.` }
  const kind = falling(reading.code)
  const now = `${place.name} · ${describe(reading.code)} ${Math.round(reading.temp)}°C`
  return { text: `${now} → ${kind ? `${NAMES[kind]} is on.` : 'nothing to show until it rains or snows. Try /snow or /rain.'}` }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'snow', description: 'Turn the snow backdrop on, or off again' })
    await $.command.register({ name: 'rain', description: 'Turn the rain backdrop on, or off again' })
    await $.command.register({
      name: 'weather',
      description: 'Follow the real weather, or stop. Set your city: /weather London',
    })
    if ((await $.store.get('isHidden')) !== true) {
      const mode = await getMode($)
      active = mode
      if (mode === 'auto') {
        watch($)
        // The session needn't wait for the weather.
        void follow($).catch(error => $.ui.log(`live-sky: ${String(error)}`))
      } else await show($, mode)
    }
    return next(e)
  })

  on('command.run', { command: 'snow' }, ($, e) => choose($, 'snow', e.args))
  on('command.run', { command: 'rain' }, ($, e) => choose($, 'rain', e.args))
  on('command.run', { command: 'weather' }, ($, e) => chooseAuto($, e.args))

  // An empty cell beside the prompt, over the snow or the pool: it holds the pointer in a drag.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !(await read($, isOn))) return next(e)

    const { Box, Client } = $.ui.resolve(e)
    const width = Math.max(20, e.props.floatColumns - e.props.maxColumns)
    const height = Math.max(3, Math.min(12, e.props.floatRows + 1))
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={-1} bottom={-1} width={width} height={height}>
          <Client key="hand" module="./hand.tsx" props={null} width="100%" height="100%" />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    const { scene } = e.props
    if ((scene !== 'snow' && scene !== 'rain') || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    if (!(await read($, isOn))) return next(e)

    const [width, height] = e.surface === 'mobile' ? [600, 1200] : [1600, 1000]
    const { Shader, Svg } = $.ui.resolve(e)
    if (scene === 'rain') {
      return (
        <Shader module="./rain.ts">
          <Svg source={drawStreaks(width, height)} alt="Rain falling on a pool" isInteractive />
        </Shader>
      )
    }
    return (
      <Shader module="./snow.ts">
        <Svg source={drawFlecks(width, height)} alt="Snow falling quietly" isInteractive />
      </Shader>
    )
  })
}
