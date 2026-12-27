export type Weather = 'snow' | 'rain'
/** A scene of one's own choosing, or `auto`: whatever falls outside, and nothing when nothing does. */
export type Mode = Weather | 'auto'
export type Place = { name: string; lat: number; lon: number }
export type Reading = { code: number; temp: number; at: number }
/** Whether the snow is on. */
export type IsOn = boolean

declare module 'claude-code' {
  interface PluginState {
    'live-sky': { isOn: IsOn }
  }
}
