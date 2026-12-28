import { validCoordinates } from './nearbyGym.js'

// Use the server's active row and coordinates, not unverified discovery pins.
export function activeTransitGyms(rows, candidates) {
  if (!Array.isArray(rows)) return []
  const allowed = new Map(candidates.map(gym => [gym.id, gym]))
  const seen = new Set()
  return rows.flatMap(row => {
    const candidate = allowed.get(row?.id)
    if (!candidate || seen.has(row.id) || row.active !== true ||
        row.brand !== candidate.brand || typeof row.name !== 'string' ||
        typeof row.address !== 'string' || !validCoordinates(row.lat, row.lng)) return []
    seen.add(row.id)
    return [{id:row.id,name:row.name,brand:row.brand,address:row.address,lat:row.lat,lng:row.lng}]
  })
}

export function mergeGymDirectory(registered, official, osm, transit, proposals) {
  const activeIds = new Set(registered.map(gym => gym.id))
  const replacedIds = new Set(transit.map(gym => gym.replacesOsmId).filter(Boolean))
  return [...registered, ...official, ...transit.filter(gym => !activeIds.has(gym.id)),
    ...osm.filter(gym => !replacedIds.has(gym.id)), ...proposals]
}
