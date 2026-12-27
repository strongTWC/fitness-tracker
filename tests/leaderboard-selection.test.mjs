import test from 'node:test'
import assert from 'node:assert/strict'
import { readLastGroup, rememberGroup, selectMemberGroup } from '../src/lib/leaderboardSelection.js'
const values = new Map()
globalThis.localStorage = {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
const groups = [{ id:'a' },{ id:'b' }]
test('separate account selection',()=>{rememberGroup('one','b');rememberGroup('two','a');assert.equal(readLastGroup('one'),'b');assert.equal(readLastGroup('two'),'a');assert.equal(readLastGroup('three'),null)})
test('only current membership is selectable',()=>{assert.equal(selectMemberGroup(groups,'b').id,'b');assert.equal(selectMemberGroup(groups,'removed').id,'a');assert.equal(selectMemberGroup([], 'b'),null)})
test('disabled localStorage cannot crash app',()=>{globalThis.localStorage={getItem(){throw Error()},setItem(){throw Error()}};assert.equal(readLastGroup('one'),null);assert.doesNotThrow(()=>rememberGroup('one','a'))})
