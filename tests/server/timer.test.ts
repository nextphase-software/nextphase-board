// SPDX-License-Identifier: Apache-2.0
import {test,beforeAll,afterAll,afterEach,inject} from 'vitest';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {makeDriver} from 'board-test-driver';
import {encode,decode} from '../../packages/board-sync/src/session.ts';
import type {Context,Driver,Peer} from './driver-types.ts';
declare module 'vitest' { export interface ProvidedContext { board:Context; runner:string; } }
const context=inject('board'),runner=inject('runner');
let driver:Driver,f:any,at=Date.now(),pass=0,fail=0;
const peers:Peer[]=[],docs:Y.Doc[]=[],measure:Record<string,any>={};
const rpcs=['board_role','access_changes_after','lifecycle_value','carry_board_mentions','copy_saved_board'];
beforeAll(async()=>{driver=await makeDriver(context);});
afterEach(async()=>{for(const rpc of rpcs)await helper('proxy',{rpc,release:rpc,fail:false,failAfter:false,hold:false,holdBefore:false});await driver.control({releaseRoom:true,holdRoom:'',failTimer:'',failHistory:'',failCheckpoint:'',fixedNow:null,fenceUnreadable:false});for(const p of peers.splice(0))await p.close();for(const d of docs.splice(0))d.destroy();});
afterAll(async()=>{await driver.close();console.log('SUMMARY-TIMER '+JSON.stringify({runner,pass,fail,measure}));});
async function helper(action:string,value:unknown={}):Promise<any>{const r=await fetch(context.helperUrl+'/'+action,{method:'POST',body:JSON.stringify(value)});const result=await r.json();assert(r.ok,JSON.stringify(result));return result;}
const rpc=(name:string,parameters:unknown)=>helper('rpc',{name,parameters});
async function req(path:string,who='owner',method='GET',body?:unknown){return driver.request(path,{method,headers:{Authorization:'Bearer '+f.people[who].token,Origin:context.origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function ok(path:string,who='owner',method='GET',body?:unknown,status=200):Promise<any>{const r=await req(path,who,method,body);assert.equal(r.status,status,await r.clone().text());return r.json();}
async function until<T>(read:()=>T|Promise<T>,accepts:(v:T)=>boolean=v=>!!v):Promise<NonNullable<T>>{const end=Date.now()+10000;for(;;){const v=await read();if(accepts(v))return v as NonNullable<T>;if(Date.now()>=end)throw Error('Timer condition timeout');await new Promise(r=>setTimeout(r,10));}}
async function clock(value:number){at=value;await driver.control({fixedNow:at});}
async function advance(delta=1001){await clock(at+delta);}
async function freshTokens(){for(const p of Object.values(f.people) as any[])p.token=await helper('token',{person:p,options:{now:at,exp:Math.floor(at/1000)+86400}});}
async function join(who='owner',board=f.a){const ticket=await ok(`/boards/${board}/join-tickets`,who,'POST',undefined,201),p=await driver.connect(`/boards/${board}/join?ticket=${ticket.ticket}`);peers.push(p);const j=await p.next('joined'),doc=new Y.Doc();docs.push(doc);Y.applyUpdate(doc,decode(j.update));return {p,j,doc};}
type Client=Awaited<ReturnType<typeof join>>;
const row=async()=>{const rows=await driver.rows(f.a,'workshop_timer');assert.equal(rows.length,1);return rows[0];};
const snapshot=async()=>{const r=await row();return {status:r.status,durationMs:r.duration_ms,endsAtServerMs:r.ends_at_server_ms,remainingMs:r.remaining_ms,version:r.version,timerId:r.timer_id};};
async function message(c:Client,action:string,extra:any={},pace=true){if(pace)await advance();const t=await snapshot();return {kind:'timer_command',requestId:crypto.randomUUID(),epoch:c.j.epoch,restoreGeneration:c.j.restoreGeneration,timerId:t.timerId,expectedVersion:t.version,action,...(action==='start'?{durationMs:180000}:{}),...extra};}
async function answer(c:Client,m:any){c.p.send(m);return until(()=>c.p.messages.find(v=>v.requestId===m.requestId&&(v.kind==='timer_result'||v.kind==='timer_refused'||v.kind==='timer_sample')));}
async function command(c:Client,action:string,extra:any={},pace=true){return answer(c,await message(c,action,extra,pace));}
async function accepted(c:Client,action:string,extra:any={},pace=true){const v=await command(c,action,extra,pace);assert.equal(v.kind,'timer_result',JSON.stringify(v));return v;}
async function read(c:Client){return answer(c,{kind:'timer_read',requestId:crypto.randomUUID(),epoch:c.j.epoch,restoreGeneration:c.j.restoreGeneration});}
async function operator(action:string,body?:unknown){return driver.request(`/operator/boards/${f.a}/${action}`,{method:'POST',headers:{'Board-Operator-Key':context.operatorKey,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function backup(){const r=await operator('backup');assert.equal(r.status,200,await r.clone().text());return r.json() as Promise<any>;}
async function sql(sql:string,bindings:any[]=[]){await driver.control({board:f.a,roomSQL:[{sql,bindings}]});}
async function edit(c:Client,title:string){const vector=Y.encodeStateVector(c.doc);c.doc.getMap('board').set('title',title);const m={kind:'edit',requestId:crypto.randomUUID(),epoch:c.j.epoch,restoreGeneration:c.j.restoreGeneration,update:encode(Y.encodeStateAsUpdate(c.doc,vector))};c.p.send(m);return until(()=>c.p.messages.find(v=>v.requestId===m.requestId&&['saved','refused'].includes(v.kind)));}
const versions=()=>ok(`/boards/${f.a}/versions`);
async function intent(c:Client){const list=await versions(),v=list.versions[0];await edit(c,'Before pending history');const head=(await versions()).head;const input={requestId:crypto.randomUUID(),expectedRevision:head.revision,expectedGeneration:head.generation};await driver.control({failHistory:'fence'});const r=await req(`/boards/${f.a}/versions/${v.id}/restore`,'owner','POST',input);assert.equal(r.status,503);const rows=await driver.rows(f.a,'history_requests');assert(rows.some(r=>JSON.parse(r.result).phase==='intent'));assert((await driver.rows(f.a,'history_intent_chunks')).length>0);return {input,v};}
async function historyRestore(v:any,input:any){return ok(`/boards/${f.a}/versions/${v.id}/restore`,'owner','POST',input);}
const check=(id:number,name:string,fn:()=>Promise<void>)=>test(`S${id} ${name}`,async()=>{try{await import('../../packages/board-sync/src/timer.ts');f=await helper('removal-fixture');await clock(Date.now());await freshTokens();await fn();pass++;console.log(`PASS: S${id} ${name}`);}catch(e){fail++;console.log(`FAIL: S${id} ${name}`);throw e;}});
test('team board open bounds repeated authority calls', async () => {
  f = await helper('removal-fixture');
  await clock(Date.now());
  await freshTokens();
  const authorityRpcs = ['lifecycle_value', 'access_changes_after', 'board_role'];
  const samples: { phase: string; ms: number; calls: number }[] = [];
  try {
    for (const rpc of authorityRpcs) await helper('proxy', { rpc, delayMs: 30 });
    // Keep each socket open through the next join so close processing stays
    // outside the measured interval. No presence or workshop commands are sent.
    for (let index = 0; index < 4; index++) {
      await helper('proxy', { clearLog: true });
      const start = Date.now();
      const { j, doc } = await join();
      const ms = Date.now() - start;
      const log = await helper('proxy');
      const calls = log.filter((entry: { name: string; parameters: { board?: string } }) =>
        entry.parameters.board === f.a && authorityRpcs.includes(entry.name)).length;
      samples.push({ phase: index === 0 ? 'first open' : 'reopen', ms, calls });
      assert.equal(doc.getMap('objects').size, 0);
      assert.equal(j.timer.status, 'idle');
      assert.equal(j.voting.session.status, 'idle');
      assert.equal(j.voting.own, null);
      assert.equal(j.spotlight.session.phase, 'idle');
    }
  } finally {
    for (const rpc of authorityRpcs) await helper('proxy', { rpc, delayMs: 0 });
  }
  console.log('MEASURE-TEAM-BOARD-OPEN ' + JSON.stringify({ runner, rpcDelayMs: 30, samples }));
  assert(samples[0].calls <= 52, 'first open exceeded the authority RPC budget');
  assert(samples.slice(1).every(sample => sample.calls <= 40), 'reopen exceeded the authority RPC budget');
});
test('revocation during room join withholds the document and workshop projections', async () => {
  f = await helper('removal-fixture');
  await clock(Date.now());
  await freshTokens();
  const { ticket } = await ok(`/boards/${f.a}/join-tickets`, 'granted', 'POST', undefined, 201);
  await helper('proxy', {
    rpc: 'board_role', hold: true, clearLog: true,
    parameters: { board: f.a, person: f.people.granted.id },
  });
  const outcome = driver.connect(`/boards/${f.a}/join?ticket=${ticket}`).then(
    peer => { peers.push(peer); return { peer }; },
    (error: Error) => ({ error }),
  );
  try {
    await until(async () => (await helper('proxy')).some((entry: { name: string; heldAt?: number }) =>
      entry.name === 'board_role' && entry.heldAt));
    await rpc('remove_grant', { board: f.a, person: f.people.granted.id });
  } finally {
    await helper('proxy', { release: 'board_role' });
  }
  const result = await outcome;
  if ('peer' in result && result.peer) {
    await until(() => result.peer.closed === 4403);
    assert(!result.peer.messages.some(message => message.kind === 'joined' || message.timer || message.voting || message.spotlight));
  } else {
    assert.match(String(result.error), /403/);
  }
});
check(225,'all effective roles control non-starter timers; denied people have no snapshot',async()=>{
 const owner=await join();for(const who of ['owner','editor','viewer','granted']){if(who==='granted')await rpc('write_board_grant',{board:f.a,person:f.people.granted.id,role:'viewer'});const c=await join(who);await accepted(owner,'start');for(const a of ['pause','resume','extend','end'])await accepted(c,a);await accepted(c,'start');await accepted(c,'end');if(['viewer','granted'].includes(who))assert.equal((await edit(c,'Denied')).reason,'role_too_low');}
 for(const who of ['plain','outsider']){const r=await req(`/boards/${f.a}/join-tickets`,who,'POST');assert.equal(r.status,404);assert(!JSON.stringify(await r.json()).includes('timer'));}
 await rpc('disable_person',{person:f.people.editor.id});assert.equal((await req(`/boards/${f.a}/join-tickets`,'editor','POST')).status,404);
});
check(226,'server stamps exact starts, UUIDs and actor-free joined snapshots',async()=>{const c=await join();assert.deepEqual(c.j.timer,{status:'idle',durationMs:0,endsAtServerMs:null,remainingMs:null,version:0,timerId:null});let id='';for(const durationMs of [1000,180000,5999000]){const r=await accepted(c,'start',{durationMs});assert.equal(r.timer.endsAtServerMs,at+durationMs);assert.equal(r.timer.durationMs,durationMs);assert.notEqual(r.timer.timerId,id);id=r.timer.timerId;assert.match(id,/^[0-9a-f-]{36}$/);await accepted(c,'end');}});
check(227,'pause freezes exact remainder and Resume uses current server time',async()=>{const c=await join(),started=await accepted(c,'start');await advance(1234);const p=await accepted(c,'pause',{},false);assert.equal(p.timer.remainingMs,178766);await advance(100000);await freshTokens();const r=await accepted(c,'resume',{},false);assert.equal(r.timer.endsAtServerMs,at+178766);assert.equal(r.timer.timerId,started.timer.timerId);assert.equal((await driver.rows(f.a,'meta')).find(r=>r.key==='revision').value,0);});
check(228,'running/paused extensions cap remaining and increase only accepted budget',async()=>{const c=await join();await accepted(c,'start',{durationMs:5999000});assert.equal((await command(c,'extend',{},false)).reason,'timer_bounds');await advance(10000);const r=await accepted(c,'extend',{},false);assert.equal(r.timer.durationMs,6009000);assert.equal(r.timer.endsAtServerMs-at,5999000);await accepted(c,'pause');const p=await accepted(c,'extend');assert(p.timer.remainingMs<=5999000);assert.equal((await command(c,'extend')).reason,'timer_bounds');});
check(229,'End clears active fields, retains server-only UUID, invalid edges refuse',async()=>{const c=await join();assert.equal((await command(c,'end')).reason,'timer_state');await accepted(c,'start');const r=await accepted(c,'end');assert.equal(r.timer.status,'idle');assert.equal(r.timer.timerId,null);assert.equal((await row()).last_actor,f.people.owner.id);assert(!JSON.stringify(r).includes('last_actor'));assert.equal((await command(c,'pause')).reason,'timer_state');});
async function race(initial:'idle'|'running'|'paused',first:string,second:string,reverse=false){const a=await join('owner'),b=await join('editor');if(initial!=='idle')await accepted(a,'start');if(initial==='paused')await accepted(a,'pause');await advance();const before=await snapshot(),one=await message(reverse?b:a,first,{},false),two=await message(reverse?a:b,second,{timerId:before.timerId,expectedVersion:before.version},false);await helper('proxy',{rpc:'board_role',holdBefore:true,clearLog:true,parameters:{board:f.a,person:f.people[reverse?'editor':'owner'].id}});(reverse?b:a).p.send(one);await until(async()=>{const log=await helper('proxy');return log.some((r:any)=>r.name==='board_role'&&r.heldAt);});(reverse?a:b).p.send(two);await helper('proxy',{release:'board_role'});const won=await until(()=>(reverse?b:a).p.messages.find(r=>r.requestId===one.requestId&&r.kind==='timer_result')),lost=await until(()=>(reverse?a:b).p.messages.find(r=>r.requestId===two.requestId&&r.kind==='timer_refused'));assert.equal(lost.reason,'timer_stale');assert.equal(won.timer.version,before.version+1);if(won.timer.status!=='idle')await accepted(reverse?b:a,'end');}
check(230,'simultaneous Starts have one first-valid winner in both receipt orders',async()=>{await race('idle','start','start');await race('idle','start','start',true);assert.equal((await driver.rows(f.a,'workshop_timer')).length,1);});
check(231,'Pause races stay ordered through awaited live authority',async()=>{for(const second of ['pause','extend','end'])for(const reverse of [false,true])await race('running','pause',second,reverse);});
check(232,'Resume races keep exact identity and first valid version',async()=>{for(const second of ['resume','extend','end'])for(const reverse of [false,true])await race('paused','resume',second,reverse);});
check(233,'duplicate/parallel extends apply once; readback needs no mutation receipt',async()=>{await race('running','extend','extend');const c=await join();await accepted(c,'start');const m=await message(c,'extend');const first=await answer(c,m);assert.equal(first.kind,'timer_result');c.p.send(m);await until(()=>c.p.messages.some(r=>r.kind==='timer_refused'&&r.requestId===m.requestId));assert.equal((await read(c)).timer.durationMs,240000);await accepted(c,'extend');assert.equal((await snapshot()).durationMs,300000);assert.equal((await driver.rows(f.a,'receipts')).length,0);});
check(234,'old identities/versions cannot affect a replacement Start',async()=>{const c=await join();const old=await accepted(c,'start');await accepted(c,'end');await accepted(c,'start');assert.equal((await command(c,'end',{timerId:old.timer.timerId,expectedVersion:old.timer.version})).reason,'timer_stale');});
check(235,'committed action/result causes match; reads/refusals/join are cause-free',async()=>{const {checkTimerFrame}=await import('../../packages/board-sync/src/timer.ts');const c=await join();assert(!('cause'in c.j));for(const action of ['start','pause','resume','extend','end']){const r=await accepted(c,action);await until(()=>c.p.messages.some(v=>v.kind==='timer_state'&&v.timer.version===r.timer.version));const state=c.p.messages.find(v=>v.kind==='timer_state'&&v.timer.version===r.timer.version)!;assert.equal(state.cause,action);assert.equal(r.cause,action);assert(checkTimerFrame(r,JSON.stringify(r).length));assert(!checkTimerFrame({...r,cause:'finish'},300));}assert(!('cause'in await read(c)));assert(!('cause'in await command(c,'end')));});
check(236,'strict malformed keys/types, duration and arithmetic refuse atomically',async()=>{const c=await join();for(const extra of [{actor:f.people.owner.id},{role:'owner'},{endsAtServerMs:at},{remainingMs:1000},{durationMs:0},{durationMs:1001},{durationMs:6000000},{durationMs:Number.MAX_SAFE_INTEGER+1},{requestId:'BAD'}]){const before=await snapshot(),m=await message(c,'start',extra);c.p.send(m);const r=await until(()=>[...c.p.messages].reverse().find(v=>v.kind==='timer_refused'&&(v.requestId===m.requestId||m.requestId==='BAD'&&v.requestId===null)));assert(['timer_bad_message','timer_bounds'].includes(r.reason));assert.deepEqual(await snapshot(),before);}});
check(237,'UTF-8 1024/1025 byte boundary stays below original outer ceiling',async()=>{const c=await join();const m=await message(c,'start');const text=JSON.stringify(m);c.p.send(text+' '.repeat(1024-text.length));assert.equal((await c.p.next('timer_result')).kind,'timer_result');await advance();const readM={kind:'timer_read',requestId:crypto.randomUUID(),epoch:c.j.epoch,restoreGeneration:c.j.restoreGeneration};const raw=JSON.stringify(readM);c.p.send(raw+' '.repeat(1025-raw.length));assert.equal((await c.p.next('timer_refused')).reason,'timer_message_too_large');c.p.send(JSON.stringify({...readM,requestId:crypto.randomUUID()})+' '.repeat(1048577));assert.equal((await c.p.next('refused')).reason,'message_too_large');c.p.send('{');assert.equal((await c.p.next('refused')).reason,'bad_message');c.p.send({kind:'unknown'});assert.equal((await c.p.next('refused')).reason,'bad_message');assert.equal((await read(c)).kind,'timer_sample');});
check(238,'five rolling attempts include invalid ones and exact 1000ms ages out',async()=>{const c=await join();for(let i=0;i<5;i++)assert.equal((await command(c,'start',{unexpected:true},false)).reason,'timer_bad_message');assert.equal((await command(c,'start',{},false)).reason,'timer_rate_limited');await advance(999);assert.equal((await command(c,'start',{},false)).reason,'timer_rate_limited');await advance(1);await accepted(c,'start',{},false);const attachments=await driver.control({board:f.a,timerAttachments:true});assert(attachments.every((a:any)=>a.timerTimes.length<=5));});
check(239,'read/mutation budgets stay separate and socket attachment survives reconstruction',async()=>{const c=await join();for(let i=0;i<5;i++)assert.equal((await read(c)).kind,'timer_sample');assert.equal((await read(c)).reason,'timer_rate_limited');await accepted(c,'start',{},false);const before=await driver.control({board:f.a,timerAttachments:true});if(runner==='workerd'){await driver.wake(f.a);assert.equal((await command(c,'extend',{},false)).kind,'timer_result');}else{await driver.control({board:f.a,reconstructTimerRoom:true});assert.equal((await command(c,'extend',{},false)).kind,'timer_result');}const after=await driver.control({board:f.a,timerAttachments:true});assert.equal(before[0].timerReadTimes.length,5);assert.equal(after[0].timerReadTimes.length,5);for(const a of after)for(const field of ['timerTimes','timerReadTimes'])assert(new TextEncoder().encode(JSON.stringify(a[field])).length<=1024);});
check(240,'timer traffic never uses edit/comment receipts or waiting and keeps document transport usable',async()=>{const c=await join();await command(c,'pause');await accepted(c,'start');await read(c);assert.equal((await driver.rows(f.a,'receipts')).length,0);assert.equal((await driver.rows(f.a,'waiting')).length,0);assert.equal((await edit(c,'Saved ordinary edit')).kind,'saved');const id=crypto.randomUUID();c.p.send({kind:'comment',requestId:id,epoch:c.j.epoch,restoreGeneration:c.j.restoreGeneration,operation:{action:'start',threadId:crypto.randomUUID(),commentId:crypto.randomUUID(),text:'Comment',anchor:{page:f.a,objectId:null,x:0,y:0,u:0,v:0}}});assert.equal((await c.p.next('comment_saved')).requestId,id);});
check(241,'held live lookup then removal publishes no protected timer state',async()=>{const c=await join('granted'),other=await join('owner',f.b);await helper('proxy',{rpc:'board_role',holdBefore:true,clearLog:true,parameters:{board:f.a,person:f.people.granted.id}});const m=await message(c,'start');c.p.send(m);await until(async()=>{const log=await helper('proxy');return log.some((r:any)=>r.name==='board_role'&&r.heldAt);});await rpc('remove_grant',{board:f.a,person:f.people.granted.id});await helper('proxy',{release:'board_role'});await until(()=>c.p.closed!==null);assert.equal(c.p.closed,4403);assert(!c.p.messages.some(r=>r.requestId===m.requestId&&r.timer));assert.equal((await read(other)).kind,'timer_sample');});
check(242,'epoch downgrade freshly admits viewer timer rights and still refuses editing',async()=>{const c=await join('editor');await rpc('write_member_role',{workspace:f.workspace,person:f.people.editor.id,role:'viewer'});await driver.control({scheduled:true});await until(()=>c.p.closed===4403);const v=await join('editor');assert.equal(v.j.role,'viewer');await accepted(v,'start');await accepted(v,'end');assert.equal((await edit(v,'No')).reason,'role_too_low');});
check(243,'expiry/old generation and reconstructed sockets cannot disclose snapshots',async()=>{const c=await join(),generation=c.j.restoreGeneration;const r=await command(c,'start',{restoreGeneration:generation+1});assert.equal(r.reason,'timer_access_changed');assert(!('timer'in r));const next=await join();await clock(at+86400001);await driver.control({board:f.a,alarm:true});await until(()=>next.p.closed===4401);});
check(244,'strict authority outage refuses timer and new joins but preserves cached ordinary paths',async()=>{const c=await join();await helper('proxy',{rpc:'access_changes_after',fail:true});const r=await command(c,'start');assert.equal(r.reason,'timer_unavailable');assert(!('timer'in r));assert.equal((await edit(c,'Cached edit')).kind,'saved');const issued=await ok(`/boards/${f.a}/join-tickets`,'owner','POST',undefined,201);assert.equal((await driver.request(`/boards/${f.a}/join?ticket=${issued.ticket}`,{headers:{Origin:context.origin}})).status,503);await helper('proxy',{rpc:'access_changes_after',fail:false});assert.equal((await read(c)).kind,'timer_sample');});
async function move(){return ok(`/boards/${f.a}/trash`,'owner','POST',{requestId:crypto.randomUUID(),expectedCycle:0});}
check(245,'held timer callbacks cannot cross Trash fence or later restoration generation',async()=>{const c=await join();await accepted(c,'start');await driver.control({holdRoom:'timer'});const m=await message(c,'extend');c.p.send(m);await move();await driver.control({releaseRoom:true});await until(()=>c.p.closed!==null);assert(!c.p.messages.some(v=>v.requestId===m.requestId&&v.kind==='timer_result'));assert.equal((await row()).status,'idle');});
check(246,'last leave/late join/starter departure and solo reload preserve side state',async()=>{const c=await join();await accepted(c,'start');const t=await snapshot();await c.p.close();await advance(10000);const next=await join('viewer');assert.deepEqual(next.j.timer,t);await accepted(next,'pause');const p=await snapshot();await next.p.close();await advance(100000);const rejoined=await join();assert.deepEqual(rejoined.j.timer,p);});
check(247,'actual workerd eviction or Node Room reconstruction preserves storage and attachments',async()=>{const c=await join();await accepted(c,'start');const t=await snapshot();if(runner==='workerd')await driver.wake(f.a);else await driver.control({board:f.a,reconstructTimerRoom:true});assert.deepEqual((await read(c)).timer,t);await accepted(c,'pause');const p=await snapshot();if(runner==='workerd')await driver.wake(f.a);else await driver.control({board:f.a,reconstructTimerRoom:true});assert.deepEqual((await read(c)).timer,p);measure.reconstruction=runner==='workerd'?'evictDurableObject with hibernated WebSockets':'new Room with existing Node SQLite and attachments';});
check(248,'ordinary restart completes real pending history intents and preserves running/paused timer',async()=>{for(const paused of [false,true]){if(paused){f=await helper('removal-fixture');await clock(Date.now());await freshTokens();}const c=await join();await accepted(c,'start');if(paused)await accepted(c,'pause');const before=await snapshot();const {v,input}=await intent(c);const chunks=await driver.rows(f.a,'history_intent_chunks');await driver.wake(f.a);await driver.control({failHistory:'',fixedNow:at});await historyRestore(v,input);const next=await join();assert.deepEqual(next.j.timer,before);assert.equal((await driver.rows(f.a,'history_intent_chunks')).length,0);assert(chunks.length>0);assert(!((await driver.rows(f.a,'meta')).some(r=>r.key==='explicit_recovery_pending')));}});
check(249,'end/zero-window/deadline normalization increments once without replay',async()=>{const c=await join(),r=await accepted(c,'start',{durationMs:1000});const end=r.timer.endsAtServerMs;await clock(end-1);assert.equal((await read(c)).timer.status,'running');await clock(end);assert.equal((await command(c,'pause',{},false)).reason,'timer_state');await clock(end+2499);assert.equal((await read(c)).timer.status,'running');await clock(end+2500);await driver.control({board:f.a,alarm:true});assert.equal((await read(c)).timer.status,'idle');assert.equal((await snapshot()).version,r.timer.version+1);await advance(100000);await driver.control({board:f.a,alarm:true});assert.equal((await snapshot()).version,r.timer.version+1);assert(c.p.messages.some(m=>m.kind==='timer_state'&&m.cause==='expire'));});
check(250,'running/paused logical backup explicitly excludes workshop and marker state',async()=>{const c=await join();for(const action of ['start','pause']){await accepted(c,action);const b=await backup();assert(!('workshop_timer'in b.tables));assert.equal(b.tables.meta.find((r:any)=>r.key==='storage_version').value,9);assert(!b.tables.meta.some((r:any)=>/timer|explicit_recovery/.test(r.key)));}});
check(251,'all timer/marker backup injections refuse before any fence or local write',async()=>{await join();const original=await backup(),before=await snapshot(),fence=await driver.control({board:f.a,fences:true});for(const change of [(b:any)=>b.timer={},(b:any)=>b.tables.workshop_timer=[],(b:any)=>b.tables.meta.push({key:'timer',value:1}),(b:any)=>b.tables.meta.push({key:'explicit_recovery_pending',value:1}),(b:any)=>b.tables.meta.push({key:'explicit_recovery_generation',value:1}),(b:any)=>b.tables.versions[0].timer=1]){const b=structuredClone(original);change(b);assert.equal((await operator('restore',b)).status,400);assert.deepEqual(await snapshot(),before);assert.equal(await driver.control({board:f.a,fences:true}),fence);}});
check(252,'explicit recovery wins over intent, retries once, logical restore cannot overtake intent',async()=>{for(const paused of [false,true]){if(paused){f=await helper('removal-fixture');await clock(Date.now());await freshTokens();}const c=await join(),b=await backup();await accepted(c,'start');if(paused)await accepted(c,'pause');const before=await snapshot(),{v,input}=await intent(c);assert.equal((await operator('restore',b)).status,503);assert.deepEqual(await snapshot(),before);if(runner==='node'){assert(driver.volumeCopy);await driver.control({failHistory:''});await driver.volumeCopy!(f.a);await driver.control({failHistory:'local',fixedNow:at});}else{await driver.control({failHistory:'local'});await driver.control({board:f.a,markRecovery:true});await driver.wake(f.a);}
 const failed=await req(`/boards/${f.a}/export`);assert.equal(failed.status,503);assert.equal((await row()).status,'idle');const reservation=(await driver.rows(f.a,'meta')).find(r=>r.key==='explicit_recovery_generation');assert(reservation);assert((await driver.rows(f.a,'history_intent_chunks')).length>0);await driver.wake(f.a);await driver.control({failHistory:'',fixedNow:at});await historyRestore(v,input);const next=await join();assert.equal(next.j.timer.status,'idle');assert.equal(next.j.timer.version,0);assert(!((await driver.rows(f.a,'meta')).some(r=>r.key==='explicit_recovery_pending')));assert.equal((await driver.rows(f.a,'history_intent_chunks')).length,0);
 await accepted(next,'start');if(paused)await accepted(next,'pause');assert.equal((await operator('restore',b)).status,200);assert.equal((await join()).j.timer.status,'idle');}
 measure.explicitRecovery=runner==='node'?'real stopped volume copy and mark-restored-volume.mjs, running and paused intents':'explicit marker before evicted object load, running and paused intents';
 if(runner==='workerd')await providerRecoveryCases();
});
check(253,'Trash reset/restore and purge erase timer files/tables/alarms without late recreation',async()=>{const c=await join(),other=await join('owner',f.b);await accepted(c,'start');await move();assert.equal((await row()).status,'idle');await ok(`/workspaces/${f.workspace}/trash/${f.a}/restore`,'owner','POST',{requestId:crypto.randomUUID(),expectedCycle:1});assert.equal((await join()).j.timer.status,'idle');await ok(`/boards/${f.a}/trash`,'owner','POST',{requestId:crypto.randomUUID(),expectedCycle:1});await ok(`/workspaces/${f.workspace}/trash/${f.a}/delete`,'owner','POST',{requestId:crypto.randomUUID(),expectedCycle:2});const inventory=await driver.control({board:f.a,inventory:true});if(runner==='node'){assert.deepEqual(inventory.files,[]);assert.equal(inventory.timer,false);}else{assert.deepEqual(inventory.tables,[]);assert.equal(inventory.alarm,null);}assert.equal((await read(other)).kind,'timer_sample');});
check(254,'actual runner row, bounded attachments/markers and maximal exact frames; atomic failure',async()=>{const {checkTimerFrame}=await import('../../packages/board-sync/src/timer.ts');const c=await join(),before=await snapshot();await driver.control({failTimer:'write'});assert.equal((await command(c,'start')).reason,'timer_unavailable');assert.deepEqual(await snapshot(),before);await driver.control({failTimer:''});const r=await accepted(c,'start');const n=Number.MAX_SAFE_INTEGER;await sql('UPDATE workshop_timer SET duration_ms=?,ends_at_server_ms=?,version=?',[n,n-2500,n-1]);const actual=await row(),rowBytes=new TextEncoder().encode(JSON.stringify(actual)).length;assert(rowBytes<=1024);const sample=await read(c);const t={...sample.timer,endsAtServerMs:n,version:n};const stamped={timer:t,serverNowMs:n,restoreGeneration:n};const sizes:any={row:rowBytes};for(const frame of [{kind:'timer_result',requestId:r.requestId,...stamped,cause:'extend'},{kind:'timer_state',...stamped,cause:'expire'},{kind:'timer_sample',requestId:r.requestId,...stamped},{kind:'timer_refused',requestId:r.requestId,reason:'timer_message_too_large',...stamped}]){const size=new TextEncoder().encode(JSON.stringify(frame)).length;assert(checkTimerFrame(frame,size));assert(size<=1024);sizes[frame.kind]=size;}for(const key of ['explicit_recovery_pending','explicit_recovery_generation']){const marker={key,value:key.endsWith('generation')?n:1};sizes[key]=new TextEncoder().encode(JSON.stringify(marker)).length;assert(sizes[key]<=1024);}const attachments=await driver.control({board:f.a,timerAttachments:true});for(const a of attachments)for(const key of ['timerTimes','timerReadTimes'])assert(new TextEncoder().encode(JSON.stringify(a[key])).length<=1024);measure.bytes=sizes;console.log('MEASURE-S254 '+JSON.stringify({runner,...sizes}));});
check(255,'timer-only work leaves canonical/revision/edited-at/identifiers/history unchanged',async()=>{const c=await join();await edit(c,'Confirmed content');const content=await(await req(`/boards/${f.a}/export`)).text(),b=await backup();for(const action of ['start','pause','resume','extend','end']){await accepted(c,action);await read(c);}assert.equal(await(await req(`/boards/${f.a}/export`)).text(),content);const after=await backup();for(const table of ['identifiers','versions','version_chunks','receipts','edits'])assert.deepEqual(after.tables[table],b.tables[table]);for(const key of ['revision','last_edit_at','history_capture_sha256','history_capture_bytes'])assert.deepEqual(after.tables.meta.find((r:any)=>r.key===key),b.tables.meta.find((r:any)=>r.key===key));});
check(256,'actual document-history replacement retains current live timer and refreshes generation',async()=>{for(const paused of [false,true]){if(paused){f=await helper('removal-fixture');await clock(Date.now());await freshTokens();}const c=await join(),v=(await versions()).versions[0];await edit(c,'New content');await accepted(c,'start');if(paused)await accepted(c,'pause');const t=await snapshot(),head=(await versions()).head;await historyRestore(v,{requestId:crypto.randomUUID(),expectedRevision:head.revision,expectedGeneration:head.generation});const next=await join();assert(next.j.restoreGeneration>c.j.restoreGeneration);assert.deepEqual(next.j.timer,t);await driver.wake(f.a);await driver.control({fixedNow:at});const rejoined=await join();assert.deepEqual(rejoined.j.timer,t);assert.equal((await command(rejoined,'end')).kind,'timer_result');assert(!JSON.stringify(await backup()).includes('workshop_timer'));}});


async function providerRecoveryCases() {
 for(const paused of [false,true]) {
  f=await helper('removal-fixture');await clock(Date.now());await freshTokens();
  const c=await join();await accepted(c,'start');if(paused)await accepted(c,'pause');
  const {v,input}=await intent(c),chunks=await driver.rows(f.a,'history_intent_chunks');
  const pending=(await driver.rows(f.a,'history_requests')).find(r=>JSON.parse(r.result).phase);
  assert.equal(JSON.parse(pending.result).phase,'intent');
  await driver.control({failHistory:'local'});
  const signal=await driver.control({board:f.a,providerRecovery:true});
  assert(signal.recoveryGeneration>0);
  assert(!(await driver.rows(f.a,'meta')).some(r=>r.key==='explicit_recovery_pending'));
  await driver.wake(f.a); // Existing timer/intent copy plus only the separate fence signal.
  assert.equal((await req(`/boards/${f.a}/export`)).status,503);
  assert.equal((await row()).status,'idle');assert.equal((await row()).version,0);
  assert.deepEqual(await driver.rows(f.a,'history_intent_chunks'),chunks);
  const reservation=(await driver.rows(f.a,'meta')).find(r=>r.key==='explicit_recovery_generation');
  assert(reservation.value>signal.generation);
  // A second reset would now fail. Keep this failure active through successful
  // completion/rejoin, proving retry uses the existing reset reservation.
  await driver.control({failTimer:'write'});await driver.wake(f.a);
  assert.equal((await req(`/boards/${f.a}/export`)).status,503);
  await driver.control({failHistory:''});
  await helper('proxy',{rpc:'access_changes_after',fail:true});
  assert.equal((await req(`/boards/${f.a}/export`)).status,503);
  assert((await driver.rows(f.a,'meta')).some(r=>r.key==='explicit_recovery_pending'));
  await helper('proxy',{rpc:'access_changes_after',fail:false});
  await historyRestore(v,input);const next=await join();
  assert.equal(next.j.timer.status,'idle');assert.equal(next.j.timer.version,0);
  assert.equal((await driver.rows(f.a,'history_intent_chunks')).length,0);
  assert(!(await driver.rows(f.a,'meta')).some(r=>r.key==='explicit_recovery_pending'));
  assert.equal((await driver.rows(f.a,'versions')).length,3);
  await driver.control({failTimer:''});
 }
 measure.providerRecovery='independent recover fence raise, actual workerd eviction, running/paused accepted intents, post-reservation failure, strict replay denial and write-blocked retry';
}
