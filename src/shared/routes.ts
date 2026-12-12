import type { StationId } from './music.js'
export const route = ['sunset', 'market', 'train', 'lofi', 'vaporwave', 'techno'] as const
export type StationName = (typeof route)[number]

export function routeId(name: unknown): StationId | undefined {
  const id = route.findIndex((station) => station === name)
  return stationId(id) ? id : undefined
}

export function stationId(value: number): value is StationId {
  return Number.isInteger(value) && value >= 0 && value < route.length
}
