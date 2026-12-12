import type { StationId } from './music.js'
export const route = ['sunset', 'market', 'train', 'lofi', 'vaporwave', 'techno']

export function stationId(value: number): value is StationId {
  return Number.isInteger(value) && value >= 0 && value < route.length
}
