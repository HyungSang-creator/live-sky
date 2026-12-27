import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Auto, Mode, Place, Reading, Scene, Weather } from '../types'
import { drawFlecks, drawStreaks } from './still'
import { CHECK_EVERY, describe, falling, findPlace, HOME, readWeather } from './weather'

const NAMES: Record<Scene, string> = {
  snow: 'Snow',
  rain: 'Rain',
  'snow-simple': 'Simple snow',
  'rain-simple': 'Simple rain',
}
const COMMANDS: Record<Auto, string> = { auto: 'weather', 'auto-simple': 'weather-simple' }
const isAuto = (mode: Mode): mode is Auto => Object.hasOwn(COMMANDS, mode)
const sceneFor = (kind: Weather | null, mode: Auto): Scene | null =>
  kind && mode === 'auto-simple' ? `${kind}-simple` : kind
const isScene = (name: unknown): name is Scene => typeof name === 'string' && Object.hasOwn(NAMES, name)

const isOn = atom({ plugin: 'live-sky', key: 'isOn' } as const, false)
const isPlayable = atom({ plugin: 'live-sky', key: 'isPlayable' } as const, false)

/** What is drawn now; not known until something has been, as after a reload. */
let shown: Scene | null | undefined
/** What this session is set to, or null when off: the weather is on even while it shows nothing. */
let active: Mode | null = null
let timer: { cancel: () => void } | null = null

async function show($: EngineInterface, scene: Scene | null): Promise<void> {
  if (scene === shown) return
  shown = scene
  if (scene) {
    // All bring their own dark ground. Any glass has the app blur a band round the message box,
    // 6 points at the least whatever is asked for, and it drops a tint's alpha. With none it is
    // clean, and the app covers all below the box's top edge.
    await $.theme.set({ backdrop: { scene, glass: false }, overrideColorScheme: 'dark' })
  } else {
    // No backdrop at all, so there is nothing for the GPU to draw.
    await $.theme.clear()
  }
  await update($, isOn, () => scene !== null)
  await update($, isPlayable, () => scene === 'snow' || scene === 'rain')
}

const getMode = async ($: EngineInterface): Promise<Mode> => {
  // Under `mode`, not the earlier `weather`: what was chosen before the weather led is let go.
  const kept = await $.store.get('mode')
  return isScene(kept) || kept === 'auto-simple' ? kept : 'auto'
}

/** Shows what falls outside now. When the weather can't be had, what is there stays. */
async function follow($: EngineInterface): Promise<{ place: Place; reading: Reading | null }> {
  const place = ((await $.store.get('place')) ?? HOME) as Place
  const reading = await readWeather($, place)
  // Something else may have been chosen while it was being asked, here or in another session.
  const mode = await getMode($)
  if (reading && isAuto(mode) && (await $.store.get('isHidden')) !== true) {
    await show($, sceneFor(falling(reading.code), mode))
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

async function choose($: EngineInterface, weather: Scene, args: string): Promise<{ text: string }> {
  const word = args.trim()
  if (word === 'off' || (word === '' && active === weather)) return hide($, weather)
  active = weather
  await $.store.set('isHidden', false)
  await $.store.set('mode', weather)
  unwatch()
  await show($, weather)
  return { text: `${NAMES[weather]} is on. Type /${weather} again to turn it off.` }
}

async function chooseAuto($: EngineInterface, mode: Auto, args: string): Promise<{ text: string }> {
  const word = args.trim()
  if (word === 'off' || (word === '' && active === mode)) return hide($, COMMANDS[mode])
  if (word !== '' && word !== 'on') {
    const found = await findPlace($, word).catch(() => null)
    if (!found) return { text: `Couldn't find '${word}'. Check the spelling or your connection, or try a bigger city nearby.` }
    await $.store.set('place', found)
  }
  await $.store.set('isHidden', false)
  await $.store.set('mode', mode)
  active = mode
  watch($)
  const { place, reading } = await follow($)
  if (!reading) return { text: `Couldn't get the weather for ${place.name}. It will check again in 10 minutes.` }
  const scene = sceneFor(falling(reading.code), mode)
  const now = `${place.name} · ${describe(reading.code)} ${Math.round(reading.temp)}°C`
  return { text: `${now} → ${scene ? `${NAMES[scene]} is on.` : 'nothing to show until it rains or snows. Try /snow or /rain.'}` }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'snow', description: 'Turn the snow backdrop on, or off again' })
    await $.command.register({ name: 'rain', description: 'Turn the rain backdrop on, or off again' })
    await $.command.register({ name: 'snow-simple', description: 'Just falling snow, nothing to play with. Again to turn it off' })
    await $.command.register({ name: 'rain-simple', description: 'Just falling rain, nothing to play with. Again to turn it off' })
    await $.command.register({
      name: 'weather',
      description: 'Follow the real weather, or stop. Set your city: /weather London',
    })
    await $.command.register({
      name: 'weather-simple',
      description: 'Follow the real weather with just falling snow or rain, or stop',
    })
    if ((await $.store.get('isHidden')) !== true) {
      const mode = await getMode($)
      active = mode
      if (isAuto(mode)) {
        watch($)
        // The session needn't wait for the weather.
        void follow($).catch(error => $.ui.log(`live-sky: ${String(error)}`))
      } else await show($, mode)
    }
    return next(e)
  })

  on('command.run', { command: 'snow' }, ($, e) => choose($, 'snow', e.args))
  on('command.run', { command: 'rain' }, ($, e) => choose($, 'rain', e.args))
  on('command.run', { command: 'snow-simple' }, ($, e) => choose($, 'snow-simple', e.args))
  on('command.run', { command: 'rain-simple' }, ($, e) => choose($, 'rain-simple', e.args))
  on('command.run', { command: 'weather' }, ($, e) => chooseAuto($, 'auto', e.args))
  on('command.run', { command: 'weather-simple' }, ($, e) => chooseAuto($, 'auto-simple', e.args))

  // An empty cell beside the prompt, over the snow or the pool: it holds the pointer in a drag.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !(await read($, isPlayable))) return next(e)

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
    if (!isScene(scene) || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    if (!(await read($, isOn))) return next(e)

    const [width, height] = e.surface === 'mobile' ? [600, 1200] : [1600, 1000]
    const { Shader, Svg } = $.ui.resolve(e)
    if (scene === 'snow-simple') {
      return (
        <Shader module="./snow-simple.ts">
          <Svg source={drawFlecks(width, height)} alt="Snow falling" isInteractive />
        </Shader>
      )
    }
    if (scene === 'rain-simple') {
      return (
        <Shader module="./rain-simple.ts">
          <Svg source={drawStreaks(width, height)} alt="Rain falling" isInteractive />
        </Shader>
      )
    }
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
