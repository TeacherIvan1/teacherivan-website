import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathKey, record, shiftDay, streak } from './practiceLedger';
import { scenes } from './scenes';

test('same-day replay does not pay twice',()=>{
  const first = record(undefined,'2026-12-31',true,10);
  assert.equal(record(first,first.day,false,20),first);
  assert.equal(first.due,'2027-01-01');
  assert.equal(first.points,10);
});
test('early rehearsal never delays review',()=>{
  const one = record(undefined,'2026-12-21',true,10);
  const two = record(one,one.due,true,10);
  assert.equal(two.due,'2026-12-25');
  assert.equal(two.points,5);
  const early = record(two,'2026-12-23',true,10);
  assert.equal(early.points,0);
  assert.equal(early.due,two.due);
  const three = record(early,early.due,true,10);
  assert.equal(three.due,'2027-01-01');
  assert.equal(record(three,three.due,false,10).due,'2027-01-02');
});
test('calendar days handle duplicates, leap years and gaps',()=>{
  const dates=['2024-02-28','2024-02-28','2024-02-29'];
  assert.equal(shiftDay(dates[2],1),'2024-03-01');
  assert.equal(streak(dates,'2024-03-01'),2);
  assert.equal(streak(dates,'2024-03-02'),0);
  assert.equal(streak([],'2024-03-02'),0);
});
test('guest, legacy and named accounts are distinct',()=>{
  assert.equal(new Set(['ti_learning_path_state',pathKey(),pathKey('guest'),pathKey('user2')]).size,4);
});
test('all scenes have unique keys and separate transfer prompts',()=>{
  assert.equal(new Set(scenes.map(s=>s.id)).size,5);
  scenes.forEach(s=>{assert.notEqual(s.cue,s.transfer);assert.notEqual(s.reply,s.distractor)});
});

test('weekly plans recover once and never follow a profile switch', async () => {
  const data = new Map<string,string>();
  const saved = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>data.get(key)??null,
    setItem:(key:string,value:string)=>data.set(key,value)
  }});
  try {
    const { useSprintStore, selectSprintIdentity, recoverSprint } = await import('../sprint/sprintStore');
    const legacy = JSON.stringify({totalXp:42, completedStages:[1], day4Writing:'fixture'});
    data.set('teacherivan_sprint_state',legacy);
    selectSprintIdentity('one');
    assert.equal(useSprintStore.getState().totalXp,0);
    recoverSprint();
    recoverSprint();
    assert.equal(useSprintStore.getState().totalXp,42);
    selectSprintIdentity('two');
    recoverSprint();
    assert.equal(useSprintStore.getState().day4Writing,'');
    assert.equal(useSprintStore.getState().totalXp,0);
    selectSprintIdentity('one');
    assert.equal(useSprintStore.getState().day4Writing,'fixture');
    assert.equal(data.get('teacherivan_sprint_state'),legacy);
    const actions=useSprintStore.getState();
    for(let i=0;i<2;i++){
      actions.markReadingComplete('a');
      actions.markVideoComplete('b');
      actions.saveDay4Writing('example');
      actions.recordGameResult('c',90,100,10);
    }
    assert.equal(useSprintStore.getState().totalXp,42+40+40+60+10);
  } finally {
    if(saved) Object.defineProperty(globalThis,'localStorage',saved);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
