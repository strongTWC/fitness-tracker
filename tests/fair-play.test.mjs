import test from 'node:test'
import assert from 'node:assert/strict'
import { checkInRpc, fairPlayStatusRpc, dailyScoreState, isMissingRpc, isFreshPosition } from '../src/lib/fairPlay.js'

const missing = name => ({ code:'PGRST202',message:'Could not find the function public.'+name+'(p_gym_id, p_lat, p_lng) in the schema cache' })
const client = results => {
  const calls=[]
  return { calls, rpc:async (name,args) => {calls.push([name,args]);return results.shift()} }
}

test('v2 sends reported accuracy and keeps a successful zero-point visit',async()=>{
  const c=client([{data:{points:0,daily_limit_reached:true},error:null}])
  const r=await checkInRpc(c,'gym',13.7,100.5,45)
  assert.equal(r.data.points,0)
  assert.deepEqual(c.calls,[['check_in_v2',{p_gym_id:'gym',p_lat:13.7,p_lng:100.5,p_accuracy_m:45}]])
})
test('only exact missing-v2 discovery triggers legacy fallback',async()=>{
  const c=client([{error:missing('check_in_v2')},{data:{points:20},error:null}])
  assert.equal((await checkInRpc(c,'gym',1,2,30)).data.points,20)
  assert.deepEqual(c.calls[1],['check_in',{p_gym_id:'gym',p_lat:1,p_lng:2}])
  for (const error of [{code:'22023',message:'weak_location_accuracy'},{code:'P0001',message:'too_far'},{code:'42501',message:'not_authenticated'},{code:'PGRST202',message:'unrelated function'},{message:'network error'}]){
    const blocked=client([{error}])
    assert.equal((await checkInRpc(blocked,'gym',1,2,Infinity)).error,error)
    assert.equal(blocked.calls.length,1)
    assert.equal(blocked.calls[0][1].p_accuracy_m,null)
  }
})
test('status fallback only for missing status RPC; otherwise preserve errors',async()=>{
  const old=client([{error:missing('get_fair_play_status')}])
  assert.equal((await fairPlayStatusRpc(old)).data.active,false)
  const err={code:'P0002',message:'config_missing'}
  assert.equal((await fairPlayStatusRpc(client([{error:err}]))).error,err)
  assert.equal(isMissingRpc(missing('check_in_v2'),'get_fair_play_status'),false)
  assert.equal(isMissingRpc({code:'PGRST202',message:'Could not find the function public.get_fair_play_status without parameters'},'get_fair_play_status'),true)
})
test('UI distinguishes daily cap, active eligible, legacy and unknown state',()=>{
  assert.equal(dailyScoreState(true,true),'capped')
  assert.equal(dailyScoreState(true,false),'eligible')
  assert.equal(dailyScoreState(false,true),'legacy')
  assert.equal(dailyScoreState(undefined,false),'unknown')
})
test('freshness bound rejects stale and invalid positions',()=>{
 const now=100000
 assert.ok(isFreshPosition(now,now))
 assert.ok(isFreshPosition(now-30000,now))
 assert.ok(!isFreshPosition(now-30001,now))
 assert.ok(!isFreshPosition(undefined,now))
 assert.ok(!isFreshPosition(NaN,now))
 assert.ok(!isFreshPosition(now+5001,now))
})
