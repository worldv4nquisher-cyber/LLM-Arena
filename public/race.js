import { fighters } from './fight-engine.js';
import { fighter, node, raceTable } from './league-ui.js';
import { RaceScene } from './race-scene.js';
import { watchRace } from './race-watch.js';

const $ = id => document.getElementById(id);
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const control = $('start'), select = $('task');
const submission = $('submission'), submissions = new Map();
let scene, tasks=[];
let liveSubmission;
const counts = new Map();
const rows = new Map(fighters.map(f=>{
  const row=node('li',undefined,'lane');
  row.style.setProperty('--runner',f.color);
  const head=node('div',undefined,'lane-head'), count=node('span','0 / 5');
  head.append(node('b',f.name),count);
  const segments=node('div',undefined,'segments');
  segments.setAttribute('aria-hidden','true');
  for(let i=0;i<5;i++)segments.append(node('i'));
  row.append(head,segments);
  $('lanes').append(row);
  return [f.id,{count,segments}];
}));
const graphicsLost=()=>{$('graphics').hidden=false;scene=undefined;};
try {scene=new RaceScene($('track'),fighters,graphicsLost);}
catch {graphicsLost();}

async function json(path,body) {
  const response=await fetch(path,body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const data=await response.json();
  if(!response.ok) throw new Error(data.error??'竞速服务暂时不可用。');
  return data;
}

function showTask(task) {
  $('task-title').textContent=task.title;
  $('category').textContent=task.category;
  $('prompt').textContent=task.prompt;
  $('gates').replaceChildren(...task.gates.map((name,i)=>{
    const row=node('div',undefined,'gate');
    row.append(node('span',`0${i+1} · ${name}`),node('strong','待测'));
    return row;
  }));
  $('telemetry').textContent='提交后显示每道测试的判定。';
  $('turn').textContent='等待发车';
  liveSubmission=undefined;
  submissions.clear();
  const live=node('option','跟随实时');
  live.value='';
  submission.replaceChildren(live);
  $('submission-picker').hidden=true;
  $('code-panel').hidden=true;
  $('code-panel').open=false;
}

function updateLane(id,passed) {
  counts.set(id,passed);
  const {count,segments}=rows.get(id);
  count.textContent=`${passed} / 5`;
  [...segments.children].forEach((mark,i)=>mark.classList.toggle('on',i<passed));
}

function showMoment(type,tag,title) {
  $('moment').dataset.type=type;
  $('moment-tag').textContent=tag;
  $('moment-title').textContent=title;
  $('moment').hidden=false;
}

const submissionKey=beat=>`${beat.turn}:${beat.id}`;
function showSubmission(beat) {
  beat.tests.forEach((test,i)=>{
    const gate=$('gates').children[i];
    gate.dataset.status=test.passed?'pass':'fail';
    gate.lastElementChild.textContent=test.passed?'通过':'未过';
    gate.title=test.error??'';
  });
  const name=fighter(beat.id).name;
  const error=beat.tests.find(t=>t.error)?.error;
  $('telemetry').textContent=`${name} · 第 ${beat.turn} 轮 · ${beat.passed}/5 关${error?' · '+error:''}`;
  $('code').textContent=beat.code;
  $('code-panel').hidden=false;
}

function addSubmissions(batch,focus) {
  const entries=batch.filter(b=>b.tests);
  if(!entries.length)return;
  const group=node('optgroup');
  group.label=`第 ${batch[0].turn} 轮`;
  for(const beat of entries) {
    const option=node('option',`${fighter(beat.id).name} · ${beat.passed}/5 关`);
    option.value=submissionKey(beat);
    submissions.set(option.value,beat);
    group.append(option);
  }
  submission.append(group);
  $('submission-picker').hidden=false;
  liveSubmission=focus.tests?focus:entries[0];
  if(submission.value==='') showSubmission(liveSubmission);
}

function onTurn(batch) {
  const leaderBefore=Math.max(...counts.values());
  let focus, best=-Infinity;
  for(const beat of batch) {
    const name=fighter(beat.id).name;
    const diff=beat.passed-counts.get(beat.id);
    updateLane(beat.id,beat.passed);
    const outcome=beat.finished?'全部通过，冲线！':
      beat.action==='submit'? `${beat.passed}/5 关${diff<0?' · 测试回退':''}`:
      beat.action==='plan'?'准备中':'未提交';
    const line=node('li');
    line.append(node('b',`${name} · ${outcome}`),document.createTextNode(` — ${beat.reason}`));
    $('radio').prepend(line);
    const rank=beat.finished?20:beat.tests?.some(t=>t.error)?15:beat.action==='submit'?diff+5:0;
    if(rank>best){best=rank;focus=beat;}
  }
  $('turn').textContent=`第 ${batch[0].turn} 轮`;
  const name=fighter(focus.id).name;
  addSubmissions(batch,focus);
  const advance=focus.finished?'全部通过，冲线！':
    focus.passed>leaderBefore&&leaderBefore>0?`冲到第 ${focus.passed} 关！`:
    focus.action==='submit'?`通过 ${focus.passed}/5 关。`:'';
  $('call').textContent=`${name}：${focus.reason}。${advance}`;
  return leaderBefore<5?batch.filter(b=>b.finished).map(b=>b.id):[];
}

function showRanking(ranking) {
  const table=node('table'), head=node('tr'), thead=node('thead'), tbody=node('tbody');
  for(const label of ['名次','选手','通过','冲线轮次','积分']) head.append(node('th',label));
  thead.append(head);
  for(const row of ranking) {
    const tr=node('tr');
    for(const val of [row.finished===null?'未完赛':row.place,fighter(row.id).name,`${row.passed} / 5`,row.finished??'—',row.points]) {
      tr.append(node('td',String(val)));
    }
    tbody.append(tr);
  }
  table.append(thead,tbody);
  $('ranking').replaceChildren(table);
  $('result').hidden=false;
}

async function standings() {
  try {
    const rows=await json('/api/ladder/race');
    $('standings').replaceChildren(raceTable(rows,id=>fighter(id.replace(/^builtin:/,'')).name,'控制器'));
  } catch {
    $('standings').textContent='竞速天梯暂时不可用。';
  }
}

async function launch() {
  let present=Promise.resolve(), active=true;
  control.disabled=true;select.disabled=true;
  $('result').hidden=true;
  $('radio').replaceChildren();
  showTask(tasks.find(t=>t.id===select.value));
  for(const f of fighters)updateLane(f.id,0);
  scene?.setMode('entrance');
  $('phase').textContent='选手入场';
  $('call').textContent='五位选手入场，所有车道使用同一套测试。';
  showMoment('entrance','SYSTEM CHECK','选手入场');
  try {
    await pause(950);
    $('phase').textContent='发车倒计时';
    for(const n of [3,2,1]) {showMoment('countdown','STARTING GRID',n);await pause(650);}
    const {id}=await json('/api/race',{task:select.value});
    scene?.setMode('live');
    showMoment('go','LIGHTS OUT','开跑！');
    $('phase').textContent='比赛进行中';
    await pause(550);
    $('moment').hidden=true;
    const until=Date.now()+4*60_000;
    const replay=await watchRace({
      load:()=>json('/api/race/'+id),
      wait:()=>pause(220),
      expired:()=>!document.hidden&&Date.now()>=until,
      onTurn(batch) {
        const first=onTurn(batch);
        present=present.then(async()=>{
          if(!active||!scene)return;
          for(const beat of batch)scene.progress(beat.id,beat.passed);
          if(first.length) {
            await scene.firstFinish(first);
            if(active)scene?.setMode('live');
          }
        }).catch(graphicsLost);
      },
    });
    await present;
    const leaders=replay.ranking.filter(p=>p.place===1&&p.finished!==null);
    const names=leaders.map(p=>fighter(p.id).name).join(' / ');
    if(leaders.length) {
      $('phase').textContent='冲线回顾';
      showMoment('finish','CHEQUERED FLAG',`${names} 冲线`);
      await scene?.recapFinish(leaders.map(p=>p.id));
    }
    if(leaders.length)scene?.celebrate(replay.ranking);
    $('phase').textContent=leaders.length?'颁奖时刻':'比赛结束';
    const finishCall=leaders.length?`${names} 最先通过全部测试。`:'本场无人通过全部测试。';
    $('call').textContent=finishCall+(replay.recorded?'成绩已计入天梯与联赛。':'联赛已重置，本场不计积分。');
    showMoment('podium','OFFICIAL RESULT',leaders.length?`${names} ${leaders.length>1?'并列冠军':'夺冠'}`:'无人完赛');
    showRanking(replay.ranking);
    await standings();
  } catch(error) {
    active=false;
    $('phase').textContent='比赛未完成';
    $('call').textContent=error.message;
    $('moment').hidden=true;
    scene?.setMode('ready');
    for(const f of fighters)updateLane(f.id,0);
  } finally {
    control.disabled=false;select.disabled=false;
    control.firstChild.textContent='再跑一场 ';
  }
}

select.addEventListener('change',()=>showTask(tasks.find(t=>t.id===select.value)));
submission.addEventListener('change',()=>{
  const beat=submission.value===''?liveSubmission:submissions.get(submission.value);
  if(!beat)return;
  showSubmission(beat);
});
control.addEventListener('click',launch);
standings();
try {
  tasks=await json('/api/race/tasks');
  select.replaceChildren(...tasks.map(t=>{
    const option=node('option',t.title);
    option.value=t.id;
    return option;
  }));
  showTask(tasks[0]);
  select.disabled=false;control.disabled=false;
} catch {
  $('task-title').textContent='无法读取赛题，请刷新重试。';
}
