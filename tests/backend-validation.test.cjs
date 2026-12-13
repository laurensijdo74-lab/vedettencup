'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const Engine=require('../src/engine.js');const V=require('../functions/validation.cjs');
test('backend accepts the 32-pair preparation and active first round',()=>{
  let s=Engine.demoTournament();assert.equal(V.validateState(s).pairs.length,32);
  s=Engine.dispatch(s,{id:'validation-start',type:'START_STAGE',payload:{}},{role:'admin'});
  assert.equal(V.validateState(s).stages[0].matches.length,48);
});
test('import validation rejects wrong references and forged completed winner',()=>{
  let s=Engine.dispatch(Engine.demoTournament(),{id:'validation-start2',type:'START_STAGE',payload:{}},{role:'admin'});
  const bad=structuredClone(s);bad.stages[0].matches[0].a='unknown';assert.throws(()=>V.validateState(bad));
  const fake=structuredClone(s);fake.stages[0].matches[0].status='completed';fake.stages[0].matches[0].winner='unknown';assert.throws(()=>V.validateState(fake));
});
test('backend action validation rejects invalid IDs and oversized payloads',()=>{
  assert.throws(()=>V.validateAction({id:'../secret',type:'SET_SETTINGS',payload:{}}));
  assert.throws(()=>V.validateAction({id:'valid',type:'SET_SETTINGS',payload:{data:'a'.repeat(860000)}}));
  assert.equal(V.validateAction({id:'valid-id',type:'PAUSE',payload:{paused:true}}).id,'valid-id');
});
test('backend clamp bounds log without deleting tournament matches',()=>{
  const s=Engine.demoTournament();s.log=Array.from({length:501},(_,i)=>({id:'a'+i}));s.appliedActionIds=Array.from({length:2000},(_,i)=>'a'+i);
  const n=V.clampState(s);assert.equal(n.log.length,250);assert.equal(n.appliedActionIds.length,600);assert.equal(n.pairs.length,32);
});
