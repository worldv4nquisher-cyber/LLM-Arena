import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { fighters } from './public/fight-engine.js';

const arg = name => ['get', name];
const tasks = [
  {
    id:'endpoint', title:'实现健康检查端点', category:'WRITE AN ENDPOINT',
    prompt:'返回状态码：仅支持 GET（其他方法为 405），路径必须是 /health（否则为 404）；合法请求在服务就绪时返回 200，否则返回 503。先检查路径，再检查方法。',
    input:'{ path: string, method: string, ready: boolean }',
    tests:[
      ['路由','path',{path:'/health',method:'GET',ready:true},200],
      ['方法','method',{path:'/health',method:'POST',ready:true},405],
      ['就绪状态','ready',{path:'/health',method:'GET',ready:false},503],
      ['未知路径','path',{path:'/metrics',method:'GET',ready:true},404],
      ['校验顺序','path',{path:'/healthz',method:'POST',ready:false},404],
    ],
    start:200,
    parts:[
      ['ready', p => ['if',arg('ready'),p,503]],
      ['method', p => ['if',['eq',arg('method'),'GET'],p,405]],
      ['path', p => ['if',['eq',arg('path'),'/health'],p,404]],
    ],
  },
  {
    id:'pagination', title:'修复分页边界', category:'FIX A BUG',
    prompt:'使用从零开始的页码截取 items；负页码视为 0；每页条数限制在 1 至 3；超出末尾返回空数组。输入都是整数，不需要校验类型。',
    input:'{ items: number[], page: integer, size: integer }',
    tests:[
      ['首页','math',{items:[1,2,3],page:0,size:2},[1,2]],
      ['偏移量','math',{items:[1,2,3,4,5],page:1,size:2},[3,4]],
      ['负页码','page',{items:[1,2,3],page:-1,size:2},[1,2]],
      ['大小下限','min',{items:[1,2,3],page:0,size:0},[1]],
      ['大小上限','max',{items:[1,2,3,4],page:0,size:9},[1,2,3]],
    ],
    start:['slice',arg('items'),arg('page'),arg('size')],
    build(parts) {
      const page = parts.has('page') ? ['max',0,arg('page')] : arg('page');
      let size = arg('size');
      if(parts.has('min')) size = ['max',1,size];
      if(parts.has('max')) size = ['min',3,size];
      const from = parts.has('math') ? ['mul',page,size] : page;
      return ['slice',arg('items'),from,['add',from,size]];
    },
  },
  {
    id:'query', title:'优化批量账号查询', category:'OPTIMIZE A QUERY',
    prompt:'按 ids 的原顺序返回命中的用户 ID，保留请求中的重复 ID，忽略不存在的 ID。大批量测试的工作预算为 250：scan 按比较次数计费，indexed 按构建索引与查询次数计费。',
    input:'{ ids: number[], users: number[] }',
    tests:[
      ['命中结果','lookup',{ids:[1],users:[1,2]},[1]],
      ['过滤缺失','lookup',{ids:[8,2],users:[1,2]},[2]],
      ['请求顺序','lookup',{ids:[2,1],users:[1,2]},[2,1]],
      ['保留重复','lookup',{ids:[2,2],users:[1,2]},[2,2]],
      ['批量性能','index',{ids:Array(50).fill(95), users:Array.from({length:100},(_,i)=>i)},Array(50).fill(95)],
    ],
    start:arg('ids'),
    build(parts) {
      return parts.has('index') ? ['indexed',arg('ids'),arg('users')] :
        parts.has('lookup') ? ['scan',arg('ids'),arg('users')] : this.start;
    },
  },
];

const language = {
  get:'[get, input field]', if:'[if, condition, then, else]', eq:'[eq, a, b]',
  add:'[add, a, b]', mul:'[mul, a, b]', min:'[min, a, b]', max:'[max, a, b]',
  slice:'[slice, array, start, end]',
  scan:'[scan, ids, users]: filter ids by linear search through users',
  indexed:'[indexed, ids, users]: filter ids using a set of users',
};
export const raceTasks=tasks.map(({id,title,category,prompt,input,tests,start})=>({
  id,title,category,prompt,input,starter:start,gates:tests.map(([name])=>name),
  example:{input:tests[0][2],output:tests[0][3]},
}));
export const racePlayers=fighters.map(f=>f.id);

const numeric=(x,y)=>typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y);
const arity={get:1,if:3,eq:2,add:2,mul:2,min:2,max:2,slice:3,scan:2,indexed:2};
function copyProgram(program) {
  let nodes=0;
  function check(expr,depth) {
    if(++nodes>128||depth>16) throw new Error('表达式过大');
    if(typeof expr==='boolean'||Number.isFinite(expr)||(typeof expr==='string'&&expr.length<=100)) return expr;
    if(!Array.isArray(expr)||!Object.hasOwn(arity,expr[0])||arity[expr[0]]!==expr.length-1) throw new Error('表达式无效');
    return [expr[0],...Array.from(expr.slice(1),arg=>check(arg,depth+1))];
  }
  return check(program,0);
}

function evaluate(program,input) {
  let work=0;
  function spend(units) {
    work+=units;
    if(work>250) throw new Error('超过性能预算');
  }
  function run(expr) {
    if(!Array.isArray(expr)) return expr;
    const [op,a,b,c]=expr;
    if(op==='get') {
      if(typeof a!=='string'||!Object.hasOwn(input,a)) throw new Error('未知输入字段');
      return input[a];
    }
    const x=run(a);
    if(op==='if') return run(x?b:c);
    const y=run(b);
    if(op==='eq') return x===y;
    if(op==='slice'&&Array.isArray(x)&&numeric(y,0)) return x.slice(y,run(c));
    if((op==='scan'||op==='indexed')&&Array.isArray(x)&&Array.isArray(y)) {
      if(op==='indexed') {
        spend(x.length+y.length);
        const set=new Set(y);
        return x.filter(id=>set.has(id));
      }
      return x.filter(id=>y.some(candidate=>{spend(1);return candidate===id;}));
    }
    if(numeric(x,y)) {
      if(op==='add') return x+y;
      if(op==='mul') return x*y;
      if(op==='min') return Math.min(x,y);
      if(op==='max') return Math.max(x,y);
    }
    throw new Error('参数类型不匹配');
  }
  return run(program);
}

const styles={
  gpt:{label:'逐步实现', order:['ready','math','lookup','method','page','min','max','path','index'], batch:1, endpointBatch:2},
  claude:{label:'先读规格再提交', order:['path','math','lookup','method','ready','page','index','min','max'], batch:2, prep:1},
  gemini:{label:'优先覆盖边界', order:['path','index','page','max','ready','lookup','math','method','min'], batch:1},
  deepseek:{label:'先找最低成本解', order:['index','math','min','max','method','ready','page','path','lookup'], batch:2, prep:2},
  grok:{label:'先交一版，再按失败反馈迭代', order:[], batch:1, probe:true},
};

export function createRaceController(id) {
  const style=styles[id];
  return {id:'builtin:'+id,decide(view) {
    const task=tasks.find(t=>t.id===view.task.id);
    const keys=new Set(task.tests.map(([,key])=>key));
    const previous=view.history.toReversed().find(h=>h.action==='submit');
    if(!previous&&view.turn<=(style.prep??0)) return {action:'plan',reason:style.label};
    const parts=new Set();
    if(style.probe) {
      for(const h of view.history.filter(h=>h.action==='submit')) {
        const failure=h.tests.find(t=>!t.passed);
        if(failure) parts.add(task.tests[view.task.gates.indexOf(failure.name)][1]);
      }
    } else {
      const batch=task.id==='endpoint' ? style.endpointBatch??style.batch : style.batch;
      style.order.filter(k=>keys.has(k)).slice(0,(view.history.filter(h=>h.action==='submit').length+1)*batch).forEach(k=>parts.add(k));
    }
    const program=task.build ? task.build(parts) :
      task.parts.reduce((p,[key,apply])=>parts.has(key)?apply(p):p,task.start);
    const failure=previous?.tests.find(t=>!t.passed);
    return {action:'submit',program,reason:style.probe ?
      (failure ? `首版暴露「${failure.name}」问题，按反馈修复` : '先提交最小版本，让测试定位问题') :
      `${style.label} · 提交包含 ${parts.size} 项改动的补丁`};
  }};
}

async function decision(controller,view,ms) {
  let timer;
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve({action:'timeout'}),ms);});
  try {
    return await Promise.race([timeout,Promise.resolve().then(()=>controller.decide(structuredClone(view)))]);
  } catch {
    return {action:'invalid'};
  } finally {
    clearTimeout(timer);
  }
}

export async function runRace({taskId,controllers=racePlayers.map(createRaceController),seed=0,
  turnDelay=0,deadline=1500,onStart=()=>{},onBeat=()=>{}}) {
  const index=tasks.findIndex(t=>t.id===taskId);
  if(index<0) throw new Error('Unknown race task');
  const task=tasks[index],brief=raceTasks[index];
  const entrants=racePlayers.map((id,i)=>({id,controller:controllers[i].id,passed:0,finished:null,history:[]}));
  const beats=[];
  const initial=entrants.map(({id,controller})=>({id,controller}));
  onStart({task:brief,entrants:initial});
  for(let turn=1;turn<=8;turn++) {
    const active=entrants.filter(p=>p.finished===null);
    if(!active.length) break;
    await delay(turnDelay);
    const submissions=await Promise.all(active.map(p=>decision(controllers[racePlayers.indexOf(p.id)],{
      event:'race',task:brief,turn,you:p.id,language,history:p.history,
    },deadline)));
    for(const [i,p] of active.entries()) {
      const reply=submissions[i];
      const reason=typeof reply?.reason==='string'?reply.reason.slice(0,100):'';
      let beat={turn,id:p.id,action:'plan',reason:reason||'整理实现思路',passed:p.passed};
      if(reply?.action==='submit') {
        try {
          const program=copyProgram(reply.program);
          const tests=task.tests.map(([name,,input,expected])=>{
            try {return {name,passed:isDeepStrictEqual(evaluate(program,input),expected)};}
            catch(error) {return {name,passed:false,error:error.message};}
          });
          p.passed=tests.filter(t=>t.passed).length;
          if(p.passed===tests.length) p.finished=turn;
          beat={...beat,action:'submit',code:JSON.stringify(program),tests,passed:p.passed,finished:p.finished!==null};
        } catch(error) {beat={...beat,action:'invalid',reason:error.message};}
      } else if(reply?.action!=='plan') {
        beat={...beat,action:'invalid',reason:reply?.action==='timeout'?'提交超时，留在当前赛段':'无效指令，留在当前赛段'};
      }
      p.history.push(beat);
      beats.push(beat);
      onBeat(beat);
    }
  }
  const ordered=entrants.toSorted((a,b)=>(a.finished??Infinity)-(b.finished??Infinity)||b.passed-a.passed);
  const ranking=ordered.map(({id,controller,passed,finished})=>{
    const place=ordered.findIndex(p=>p.finished===finished&&p.passed===passed)+1;
    return {id,controller,passed,finished,place,points:finished===null?0:[10,7,5,3,1][place-1]};
  });
  return {event:'race',task:brief,seed,entrants:initial,beats,ranking};
}
