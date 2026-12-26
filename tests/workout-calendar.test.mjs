import assert from 'node:assert/strict'
import test from 'node:test'
import { dayCoverage,indexCalendar,monthCounts,currentStreak,monthGrid,moveMonth } from '../src/lib/workoutCalendar.js'
const day='2026-12-26'
const row=(timestamp,id='test')=>({timestamp,id})
test('Bangkok midnight, distinct days, newest-first detail, consecutive streak',()=>{
 const i=indexCalendar([row('2026-12-25T16:59:00Z','a'),row('2026-12-25T17:00:00Z','b'),row('2026-12-25T20:00:00Z','c')],day)
 assert.deepEqual(monthCounts(i,'2026-12',day),{days:2,checkins:3,coverage:'complete'})
 assert.deepEqual(i.byDay.get(day).map(x=>x.entry.id),['c','b'])
 assert.deepEqual(currentStreak(i,day),{count:2,exact:true})
})
test('calendar month/year rollover and leap grid',()=>{
 assert.equal(moveMonth('2026-12',1),'2027-01');assert.equal(moveMonth('2026-01',-1),'2025-12')
 assert.equal(monthGrid('2024-02').days.length,29);assert.equal(monthGrid('2024-02').cells.length%7,0)
})
test('capped history cannot assert older dates are empty',()=>{
 const i=indexCalendar(Array.from({length:500},(_,n)=>row('2026-12-24T10:00:00Z','c'+n)),day)
 assert.equal(dayCoverage(i,'2026-12-23',day),'unknown')
 assert.equal(dayCoverage(i,'2026-12-24',day),'partial')
 assert.equal(dayCoverage(i,'2026-12-25',day),'complete')
 assert.equal(monthCounts(i,'2026-11',day).coverage,'unknown')
 assert.deepEqual(monthCounts(i,'2026-12',day),{days:1,checkins:500,coverage:'partial'})
})
test('current streak extends through yesterday, unknown boundary is a lower bound',()=>{
 const i=indexCalendar(Array.from({length:500},()=>row('2026-12-25T10:00:00Z')),day)
 assert.deepEqual(currentStreak(i,day),{count:1,exact:false})
 const j=indexCalendar([row('2026-12-25T10:00:00Z')],day)
 assert.deepEqual(currentStreak(j,day),{count:1,exact:true})
})
test('empty and invalid timestamps are handled distinctly',()=>{
 const i=indexCalendar([],day);assert.deepEqual(monthCounts(i,'2026-12',day),{days:0,checkins:0,coverage:'complete'})
 const j=indexCalendar([row('not-a-date')],day);assert.equal(monthCounts(j,'2026-12',day).coverage,'partial')
})
