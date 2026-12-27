export type Weather = 'snow' | 'rain'
/** What can be drawn: the scenes one plays with, and the plain ones where it only falls. */
export type Scene = Weather | 'snow-simple' | 'rain-simple'
/** Whatever falls outside, and nothing when nothing does: to play with, or plain. */
export type Auto = 'auto' | 'auto-simple'
/** A scene of one's own choosing, or the weather's. */
export type Mode = Scene | Auto
export type Place = { name: string; lat: number; lon: number }
export type Reading = { code: number; temp: number; at: number }
/** Whether a scene is on. */
export type IsOn = boolean
/** Whether the scene that is on takes the pointer. */
export type IsPlayable = boolean

declare module 'claude-code' {
  interface PluginState {
    'live-sky': { isOn: IsOn; isPlayable: IsPlayable }
  }
}
