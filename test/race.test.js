import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { racePlayers, raceTasks, runRace } from '../race-match.js';
import { advanceFinisher, finishLine, hasCrossed, replayPosition } from '../public/race-motion.js';
import { watchRace } from '../public/race-watch.js';
import { createLadder } from '../fight-ladder.js';
import { createArena } from '../server.js';

test('all task suites judge five independent contestants and score only actual finishers', async () => {
  const champions=[];
  for(const task of raceTasks) {
    const replay=await runRace({taskId:task.id});
    assert.deepEqual(replay.entrants.map(p=>p.id),racePlayers);
    assert.ok(replay.ranking.every(p=>p.passed===task.gates.length&&p.finished!==null));
    assert.equal(replay.ranking[0].points,10);
    champions.push(replay.ranking[0].id);
    const submissions=replay.beats.filter(b=>b.action==='submit');
    assert.ok(submissions.some(b=>b.tests.some(t=>!t.passed)));
    if(task.id==='query') assert.ok(submissions.some(b=>b.tests.some(t=>t.error==='超过性能预算')));
    for(const {id,finished} of replay.ranking) {
      const beats=replay.beats.filter(b=>b.id===id);
      assert.equal(beats.at(-1).turn,finished);
      assert.equal(beats.at(-1).tests.every(t=>t.passed),true);
    }
  }
  assert.deepEqual(champions,['gpt','claude','gemini']);
});

test('controller interface accepts a different valid program, rejects invalid programs and bounds timeouts', async () => {
  const program=['if',['eq',['get','path'],'/health'],
    ['if',['eq',['get','method'],'GET'],['if',['get','ready'],200,503],405],404];
  const views=[];
  const controllers=racePlayers.map((id,i)=>({id,decide(view) {
    views.push(view);
    if(i===0||i===4) return {action:'submit',program};
    if(i===1) return {action:'submit',program:['unknown']};
    if(i===2) return {action:'submit',program:200};
    return new Promise(()=>{});
  }}));
const replay=await runRace({taskId:'endpoint',controllers,deadline:20});
  assert.ok(views.every(v=>v.event==='race'&&v.task.id==='endpoint'&&v.task.tests===undefined));
  assert.deepEqual(replay.ranking.filter(p=>p.place===1).map(p=>p.id),['gpt','grok']);
  assert.equal(replay.ranking.find(p=>p.id==='gemini').passed,1);
  assert.ok(replay.ranking.filter(p=>p.finished===null).every(p=>p.points===0));
  assert.ok(replay.beats.some(b=>b.id==='claude'&&b.action==='invalid'));
  assert.ok(replay.beats.some(b=>b.id==='deepseek'&&/超时/.test(b.reason)));
});

test('finish and recap wait for the winner to cross, independent of frame speed', () => {
  const winners=['claude'];
  const winner={id:'claude',z:-15,target:finishLine-.95};
  const grok={id:'grok',z:-17.045,target:-15};
  assert.equal(hasCrossed([winner,grok],winners),false);
  for(let i=0;i<40&&!hasCrossed([winner,grok],winners);i++) {
    winner.z=advanceFinisher(winner.z,winner.target,.085);
  }
  assert.ok(winner.z<finishLine);
  const replay=[winner,grok].map(r=>({...r,...replayPosition(r,winners)}));
  assert.equal(hasCrossed(replay,winners),false);
  assert.equal(replay[1].target,grok.z);
  assert.equal(replay[1].z,grok.z);
  for(let i=0;i<40&&!hasCrossed(replay,winners);i++) {
    replay[0].z=advanceFinisher(replay[0].z,replay[0].target,.25);
  }
  assert.ok(replay[0].z<finishLine);
  assert.ok(replay[1].z>finishLine);
});

test('polling retrieves a finished race even while rendering is suspended and the deadline has elapsed', async () => {
  const first={turn:1,id:'claude',finished:true};
  const next={turn:2,id:'grok',finished:true};
  const replay={ranking:[first,next]};
  const jobs=[{status:'running',beats:[first]},{status:'done',replay,beats:[first,next]}];
  const seen=[];
  let expired=false;
  const result=await watchRace({
    load:async()=>jobs.shift(),
    onTurn:batch=>{seen.push(...batch);return new Promise(()=>{});},
    wait:async()=>{expired=true;},
    expired:()=>expired,
  });
  assert.equal(result,replay);
  assert.deepEqual(seen,[first,next]);
});

test('race route publishes live tests and records separate league and ladder results', async t => {
  const ladder=createLadder({path:null});
  const server=createArena({env:{},ladder,raceTurnDelay:30,league:{path:null,autostart:false}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const get=async path=>(await fetch(base+path)).json();
  const post=body=>fetch(base+'/api/race',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await fetch(base+'/race')).status,200);
  const pages=['/','/royale','/code','/siege','/race'];
  for(const page of pages) {
    const markup=await (await fetch(base+page)).text();
    const nav=markup.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/)?.[0];
    for(const event of pages)assert.ok(nav?.includes(`href="${event}"`),`${page} links to ${event}`);
  }
  assert.equal((await get('/api/race/tasks')).length,3);
  assert.equal((await post({task:'missing'})).status,400);
  assert.equal((await post({seed:{toString:null}})).status,400);
  assert.equal((await post({seed:null})).status,400);
  const response=await post({task:'query'});
  assert.equal(response.status,202);
  const {id}=await response.json();
  assert.equal((await fetch(base+'/api/royale/'+id)).status,404);
  let job=await get('/api/race/'+id),live=false;
  for(let i=0;i<200&&job.status==='running';i++) {
    if(job.beats.some(b=>b.tests)) live=true;
    await delay(5);
    job=await get('/api/race/'+id);
  }
  assert.ok(live);
  assert.equal(job.status,'done');
  assert.equal(job.replay.recorded,true);
  const submissions=job.beats.filter(b=>b.turn===1&&b.action==='submit');
  assert.ok(submissions.length>1);
  assert.ok(submissions.every(b=>b.code&&b.tests.length===job.initial.task.gates.length));
  assert.ok(new Set(submissions.map(b=>b.passed)).size>1);
  assert.equal(job.replay.ranking[0].id,'gemini');
  assert.equal((await get('/api/league')).race[0].id,'gemini');
  assert.equal((await get('/api/ladder/race'))[0].id,'builtin:gemini');
  const code=await fetch(base+'/api/code',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(code.status,200);
  const codeReplay=await code.json();
  const league=await get('/api/league');
  assert.equal(league.race[0].id,'gemini');
  assert.equal(league.code.find(r=>r.wins).id,codeReplay.winner);
  assert.equal((await get('/api/ladder/code')).find(r=>r.wins).id,'builtin:'+codeReplay.winner);
  assert.deepEqual(league.siege,[]);
  assert.deepEqual(await get('/api/ladder/siege'),[]);
  assert.deepEqual(await get('/api/ladder/royale'),[]);
  assert.deepEqual(await get('/api/ladder'),[]);
});

test('a race that began before the league reset cannot restore pre-reset points', async t => {
  const ladder=createLadder({path:null});
  const recordRace=ladder.recordRace.bind(ladder);
  let allowRecord, raceFinished;
  const waiting=new Promise(resolve=>{allowRecord=resolve;});
  const finish=new Promise(resolve=>{raceFinished=resolve;});
  ladder.recordRace=async(...args)=>{
    raceFinished();
    await waiting;
    return recordRace(...args);
  };
  const server=createArena({
    env:{LEAGUE_ADMIN_TOKEN:'test-admin'},ladder,raceTurnDelay:0,
    league:{path:null,autostart:false},
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{allowRecord();return new Promise(resolve=>server.close(resolve));});
  const base='http://127.0.0.1:'+server.address().port;
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{
    'Content-Type':'application/json',Authorization:'Bearer test-admin',
  },body:JSON.stringify(body)});
  const start=await post('/api/race',{task:'endpoint'});
  assert.equal(start.status,202);
  const {id}=await start.json();
  await finish;
  assert.equal((await post('/api/league/reset',{})).status,200);
  allowRecord();
  const getRace=async()=>(await fetch(base+'/api/race/'+id)).json();
  let job=await getRace();
  for(let i=0;i<100&&job.status==='running';i++) {await delay(5);job=await getRace();}
  assert.equal(job.status,'done');
  assert.equal(job.replay.recorded,false);
  assert.deepEqual(await (await fetch(base+'/api/ladder/race')).json(),[]);
  assert.deepEqual((await (await fetch(base+'/api/league')).json()).race,[]);
});
