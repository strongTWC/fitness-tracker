import test from 'node:test'
import assert from 'node:assert/strict'
import {distanceKm,validCoordinates,filterDirectory,validateSuggestion} from '../src/lib/nearbyGym.js'
const origin={lat:13.7466,lng:100.5393}
const entries=[{id:'registered',name:'Jetts Siam Square One',brand:'Jetts',lat:13.7445,lng:100.5345,registered:true},{id:'osm',name:'Gym Example',brand:'อื่น ๆ',lat:13.747,lng:100.54},{id:'official',name:'Fitness First Bangna',brand:'Fitness First',lat:null,lng:null},{id:'far',name:'Far Gym',brand:'อื่น ๆ',lat:15,lng:100}]
test('coordinate ranges and null guards',()=>{assert(validCoordinates(0,0));assert(!validCoordinates(null,0));assert(!validCoordinates(91,10));assert(!validCoordinates(10,181));assert.equal(distanceKm(origin,entries[2]),null)})
test('nearby excludes missing and distant, ordered by distance',()=>assert.deepEqual(filterDirectory(entries,{mode:'nearby',position:origin}).map(a=>a.id),['osm','registered']))
test('nearby without location contains no candidates',()=>assert.equal(filterDirectory(entries,{mode:'nearby'}).length,0))
test('registered cannot include candidates',()=>assert.deepEqual(filterDirectory(entries,{mode:'registered'}).map(a=>a.id),['registered']))
test('brand and case-insensitive token search',()=>assert.deepEqual(filterDirectory(entries,{search:'SQUARE JETTS',brand:'Jetts'}).map(a=>a.id),['registered']))
test('candidate without coordinates searchable',()=>assert.deepEqual(filterDirectory(entries,{search:'Bangna'}).map(a=>a.id),['official']))
test('invalid proposal rejected; coordinates required',()=>{assert(validateSuggestion({name:'',address:'a'}).error);assert(validateSuggestion({name:'x',address:'a',lat:'13',lng:''}).error);assert(validateSuggestion({name:'x',address:'a',lat:'13',lng:'181'}).error);assert(validateSuggestion({name:' x ',address:'a'}).error);assert.equal(validateSuggestion({name:' x ',address:'a',lat:'13',lng:'100'}).name,'x');assert.equal(validateSuggestion({name:'x',address:'a',lat:'0',lng:'0'}).lat,0)})
