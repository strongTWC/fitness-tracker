import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { activeTransitGyms, mergeGymDirectory } from '../src/lib/transitGyms.js'
import { distanceKm, filterDirectory } from '../src/lib/nearbyGym.js'
const read = file => JSON.parse(readFileSync(new URL('../src/data/'+file, import.meta.url),'utf8'))
const transit = read('gym-transit-candidates.json')
const official = read('gym-official-candidates.json')
const osm = read('gym-osm-bangkok.json')
test('13 unique, geographically plausible, referenced pending branches (1 PLAY / 1 GYMX / 11 Anytime)',()=>{
  assert.equal(transit.length,13)
  assert.equal(new Set(transit.map(g=>g.id)).size,13)
  assert.deepEqual(Object.fromEntries(['PLAY Fitness','GYMX','Anytime Fitness'].map(b=>[b,transit.filter(g=>g.brand===b).length])),{'PLAY Fitness':1,'GYMX':1,'Anytime Fitness':11})
  for(const g of transit){
    assert(g.lat>=13.65 && g.lat<=13.85 && g.lng>=100.5 && g.lng<=100.7, g.id)
    assert.equal(g.status,'pending')
    assert.match(g.sourceUrl,/^https:\/\//)
    assert.match(g.coordinateSourceUrl,/^https:\/\//)
    assert.match(g.address,/BTS|MRT/)
  }
})
test('no candidate is eligible without validated active server row, and server coordinates win',()=>{
  const g=transit[0]
  assert.deepEqual(activeTransitGyms(null,transit),[])
  assert.deepEqual(activeTransitGyms([g,{...g,active:false},{...g,active:true,brand:'fake'},{...g,active:true,lat:100},{...g,id:'unlisted',active:true}],transit),[])
  const valid={...g,active:true,lat:g.lat+0.0001}
  const active=activeTransitGyms([valid,valid],transit)
  assert.equal(active.length,1)
  assert.equal(active[0].lat,valid.lat)
})
test('known duplicate OSM rows suppressed; original unrelated discovery rows preserved',()=>{
  const d=mergeGymDirectory([],official,osm,transit,[])
  assert.equal(d.length,official.length+osm.length+transit.length-2)
  for(const g of transit.filter(g=>g.replacesOsmId))assert(!d.some(x=>x.id===g.replacesOsmId))
  assert.equal(d.filter(g=>g.registered).length,0)
  assert(d.some(g=>g.id==='osm-node-6145393675'))
})
test('active branch shown once, pending remains unselectable; station and brand searches work',()=>{
  const active={...activeTransitGyms([{...transit[0],active:true}],transit)[0],registered:true}
  const d=mergeGymDirectory([active],official,osm,transit,[])
  assert.equal(d.filter(x=>x.id===active.id).length,1)
  assert.deepEqual(filterDirectory(d,{mode:'registered'}).map(x=>x.id),[active.id])
  assert.equal(filterDirectory(d,{search:'MRT สุทธิสาร',brand:'PLAY Fitness'})[0].id,active.id)
  assert.equal(filterDirectory(d,{search:'BTS หมอชิต',brand:'GYMX'})[0].id,'gymx-visionary-park')
  assert.equal(filterDirectory(d,{search:'MRT พระราม 9',brand:'Anytime Fitness'})[0].id,'af-th-0030')
  assert.equal(filterDirectory(d,{brand:'Anytime Fitness'}).length,11)
  const nearby=filterDirectory(d,{brand:'GYMX',mode:'nearby',position:{lat:13.8067,lng:100.5571}})
  assert.equal(nearby.length,1)
  assert(nearby[0].distance<0.1)
})
