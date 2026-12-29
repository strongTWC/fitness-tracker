// Run ONLY against an isolated native PostgreSQL test cluster (Unix socket or loopback).
// Requires pg@8.16.3 available to this script; never supply a production URL.
import pg from 'pg'
import assert from 'node:assert/strict'
const { Client } = pg
const host=process.env.FITCHECK_TEST_SOCKET || process.env.FITCHECK_TEST_HOST
const isLocal=host === '127.0.0.1' || (host?.startsWith('/tmp/') && !host.includes('..'))
if (!isLocal || !process.env.FITCHECK_TEST_PORT) {
  throw new Error('An explicit local /tmp Unix socket or loopback host and port are required')
}
const config={host,port:Number(process.env.FITCHECK_TEST_PORT),database:'fitcheck_fairplay_test',user:process.env.FITCHECK_TEST_USER||'postgres'}
const clients=Array.from({length:3},()=>new Client(config))
const [admin,a,b]=clients
try {
  await Promise.all(clients.map(c=>c.connect()))
  const db=(await admin.query('select current_database() name, inet_server_addr() addr')).rows[0]
  assert.equal(db.name,'fitcheck_fairplay_test')
  assert.ok(db.addr === null || db.addr === '127.0.0.1')
  const uid='92000000-0000-0000-0000-000000000004'
  await admin.query('insert into auth.users(id,raw_user_meta_data) values ($1,$2)',[uid,JSON.stringify({name:'Parallel synthetic fixture'})])
  await admin.query("update public.app_settings set value=to_jsonb(to_char(((clock_timestamp() at time zone 'Asia/Bangkok')::date)::timestamp,'YYYY-MM-DD\"T\"HH24:MI:SS')||'+07:00') where key='fair_play_starts_at'")
  for (const c of [a,b]) {
    await c.query('BEGIN ISOLATION LEVEL READ COMMITTED')
    await c.query('SET LOCAL ROLE authenticated')
    await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid])
  }
  const first=await a.query("select public.check_in_v2('ff-siam',13.7466,100.5347,25) r")
  assert.equal(first.rows[0].r.points,20)
  // A keeps its transaction open and B waits on the same user's advisory lock.
  const secondQuery=b.query("select public.check_in_v2('ff-centralworld',13.7466,100.5393,25) r")
  const secondPid=b.processID
  let wait=false
  for(let i=0;i<50;i++){
    const w=await admin.query('select wait_event_type,wait_event from pg_stat_activity where pid=$1',[secondPid])
    if(w.rows[0]?.wait_event_type==='Lock' && w.rows[0]?.wait_event==='advisory'){wait=true;break}
    await new Promise(r=>setTimeout(r,20))
  }
  // Release A even if B did not wait, so a failed assertion cannot hang both clients.
  await a.query('COMMIT')
  const second=await secondQuery
  await b.query('COMMIT')
  assert.equal(wait,true,'second transaction must wait on the advisory lock')
  assert.equal(second.rows[0].r.points,0)
  assert.equal(second.rows[0].r.daily_limit_reached,true)
  const result=await admin.query('select count(*)::int visits,sum(points)::int points, count(*) filter(where points>0)::int awards from public.checkins where user_id=$1',[uid])
  assert.deepEqual(result.rows[0],{visits:2,points:20,awards:1})
  console.log('FP04 PASS: two concurrent connections, advisory lock observed, both gym visits logged, only one +20 award')
} finally {
  await Promise.allSettled(clients.map(c=>c.end()))
}
