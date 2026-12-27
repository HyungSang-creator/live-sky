import type { EngineInterface } from 'claude-code'

import type { Place, Reading, Weather } from '../types'

export const MINUTE = 60_000
export const CHECK_EVERY = 10 * MINUTE
export const HOME: Place = { name: 'Seoul', lat: 37.57, lon: 126.98 }

/** Korean cities by their Korean names, which the search takes for other places. */
const PLACES: Record<string, [string, number, number]> = {
  서울: ['Seoul', 37.57, 126.98],
  부산: ['Busan', 35.18, 129.08],
  인천: ['Incheon', 37.46, 126.71],
  대구: ['Daegu', 35.87, 128.6],
  대전: ['Daejeon', 36.35, 127.38],
  광주: ['Gwangju', 35.16, 126.85],
  울산: ['Ulsan', 35.54, 129.31],
  세종: ['Sejong', 36.48, 127.29],
  수원: ['Suwon', 37.26, 127.03],
  춘천: ['Chuncheon', 37.88, 127.73],
  강릉: ['Gangneung', 37.75, 128.88],
  청주: ['Cheongju', 36.64, 127.49],
  전주: ['Jeonju', 35.82, 127.15],
  제주: ['Jeju', 33.5, 126.53],
}

/** What a WMO weather code has falling from the sky, if anything. */
export function falling(code: number): Weather | null {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain'
  return null
}

export function describe(code: number): string {
  const kind = falling(code)
  if (kind) return kind === 'snow' ? 'snow' : code >= 95 ? 'thunderstorm' : 'rain'
  return code === 0 ? 'clear' : code <= 2 ? 'mostly clear' : code === 3 ? 'overcast' : 'fog'
}

export async function findPlace($: EngineInterface, name: string): Promise<Place | null> {
  const known = PLACES[name]
  if (known) return { name: known[0], lat: known[1], lon: known[2] }

  const url = `https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&name=${encodeURIComponent(name)}`
  const answer = await $.http.fetch(url, { timeoutMs: 10_000 })
  if (!answer.ok) return null
  type Hit = { name: string; country?: string; latitude: number; longitude: number; population?: number }
  const hits = (JSON.parse(answer.text) as { results?: Hit[] }).results ?? []
  const best = [...hits].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0]
  // Two decimals is about a kilometer, all the weather needs.
  return best
    ? {
        name: best.country ? `${best.name}, ${best.country}` : best.name,
        lat: Number(best.latitude.toFixed(2)),
        lon: Number(best.longitude.toFixed(2)),
      }
    : null
}

/** The weather there now, or null when it can't be had. */
export async function readWeather($: EngineInterface, place: Place): Promise<Reading | null> {
  // Kept in the store, so all open sessions together ask once in ten minutes.
  const key = `now:${place.lat},${place.lon}`
  const now = await $.clock.now()
  const kept = ((await $.store.get(key)) ?? null) as Reading | null
  if (kept && now - kept.at >= 0 && now - kept.at < CHECK_EVERY - MINUTE / 2) return kept
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code`
    const answer = await $.http.fetch(url, { timeoutMs: 10_000 })
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
    const { current } = JSON.parse(answer.text) as { current: { temperature_2m: number; weather_code: number } }
    const reading: Reading = { code: current.weather_code, temp: current.temperature_2m, at: now }
    await $.store.set(key, reading)
    return reading
  } catch (error) {
    $.ui.log(`live-sky: ${String(error)}`)
    return null
  }
}
