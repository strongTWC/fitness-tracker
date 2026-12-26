export const GYM_SUGGESTION_KEY = 'fitcheck-nearby-suggestions-v1'
export const NEARBY_RADIUS_KM = 10

export function validCoordinates(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

export function distanceKm(a, b) {
  if (!a || !b || !validCoordinates(a.lat, a.lng) || !validCoordinates(b.lat, b.lng)) return null
  const rad = n => n * Math.PI / 180
  const h = Math.sin(rad(b.lat-a.lat)/2)**2
    + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)))
}

export function filterDirectory(entries, {search='',brand='ทั้งหมด',mode='all',position=null}={}) {
  const terms = search.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(g => {
    const haystack = [g.name,g.address,g.brand].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase()
    return (brand==='ทั้งหมด' || g.brand===brand) &&
      terms.every(t=>haystack.includes(t)) && (mode!=='registered' || g.registered===true)
  }).map(g=>({...g,distance:distanceKm(position,g)}))
    .filter(g=>mode!=='nearby' || (g.distance!==null && g.distance<=NEARBY_RADIUS_KM))
    .sort((a,b)=>mode==='nearby' ? a.distance-b.distance : 0)
}

export function validateSuggestion({name,address,lat,lng}) {
  const n=String(name??'').trim(), a=String(address??'').trim()
  if(!n || n.length>120 || !a || a.length>200) return {error:'ระบุชื่อยิมและย่านให้ครบ'}
  const la=String(lat??'').trim(), lo=String(lng??'').trim()
  if(!la || !lo) return {error:'กรุณาระบุพิกัดยิมจากแผนที่ให้ครบทั้ง Latitude และ Longitude'}
  if(!validCoordinates(Number(la),Number(lo))) return {error:'ตรวจสอบ Latitude และ Longitude ให้ถูกต้อง'}
  return {name:n,address:a,lat:Number(la),lng:Number(lo)}
}
