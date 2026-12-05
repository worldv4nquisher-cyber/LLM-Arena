import { fighters } from './public/fight-engine.js';
import { seededRng } from './public/strategy-rules.js';

export const codePlayers = fighters.map(f => f.id);
const SIZE = 7, MID = 3, MAX_HP = 100, MAX_ENERGY = 6;
const pads = [{ x: 1, z: 3 }, { x: 5, z: 3 }];
const points = [10, 7, 5, 3, 1];
const selectors = ['nearest', 'weakest', 'strongest'];
const fields = ['hp', 'energy', 'range', 'enemy.hp', 'edge', 'pad', 'round'];
const targeted = ['strike', 'shot', 'pursue', 'retreat'];
const actions = ['center', 'repair', 'fortify'];
const compare = {
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '=': (a, b) => a === b,
  '>': (a, b) => a > b, '>=': (a, b) => a >= b,
};

export const builtinPrograms = Object.freeze({
  gpt: ['WHEN enemy.hp <= 25 DO shot weakest', 'WHEN range = 1 DO strike nearest', 'WHEN edge >= 2 DO center', 'WHEN range <= 3 DO shot nearest', 'ALWAYS DO pursue nearest'].join('\n'),
  claude: ['WHEN hp <= 76 DO repair', 'WHEN range = 1 DO strike nearest', 'WHEN energy < 3 DO fortify', 'WHEN range <= 3 DO shot strongest', 'ALWAYS DO center'].join('\n'),
  gemini: ['WHEN hp <= 70 DO repair', 'WHEN enemy.hp <= 25 DO shot weakest', 'WHEN range <= 3 AND energy >= 3 DO shot nearest', 'WHEN range = 1 DO retreat nearest', 'ALWAYS DO pursue nearest'].join('\n'),
  deepseek: ['WHEN enemy.hp <= 32 DO strike weakest', 'WHEN pad = 1 AND hp <= 80 DO repair', 'WHEN range <= 3 DO shot weakest', 'WHEN edge >= 2 AND round >= 6 DO center', 'ALWAYS DO pursue weakest'].join('\n'),
  grok: ['WHEN range = 1 DO strike nearest', 'WHEN hp <= 38 DO shot nearest', 'WHEN range = 2 DO pursue nearest', 'WHEN energy >= 5 DO shot strongest', 'ALWAYS DO pursue nearest'].join('\n'),
});

export function codeTask(id) {
  return {
    event: 'code', version: 1, fighter: id, board: { size: SIZE, repairPads: pads.map(p => ({ ...p })) },
    maxLength: 640, maxRules: 10,
    prompt: [
      '为自己编写一段自动作战程序。只提交 program 字符串，不要加 Markdown。五人自由混战，没有队友。',
      '每行：WHEN <条件> [AND <条件>] DO <动作>，或最后一行 ALWAYS DO <动作>。',
      '按顺序采用第一条条件成立且动作合法的指令。都不可用时自动 fortify。',
      '条件：hp / energy / range（到本行目标的曼哈顿距离）/ enemy.hp / edge（到中心的切比雪夫距离）/ pad（在维修站为 1）/ round；运算符 < <= = >= >，整数 0–100。',
      '动作：strike、shot、pursue、retreat 后加目标 nearest / weakest / strongest；center、repair、fortify 不加目标（查 enemy 时默认 nearest）。',
      'HP 100；能量上限 6，每次行动开始 +1。strike 距离 1、伤害 32、不耗能；shot 距离 1–3、伤害 25、耗能 3；护盾使下一次命中减伤 14。',
      '移动沿棋盘四邻格走一格，不能穿过选手。维修站恢复 24 HP（第 10 轮关闭）；fortify 套盾并充能 2。第 6 轮起警戒圈收缩，第 12 轮起全场受风暴伤害。最后存活者获胜。',
    ].join('\n'),
    example: 'WHEN range = 1 DO strike nearest\nWHEN range <= 3 DO shot weakest\nALWAYS DO center',
  };
}

export function compileProgram(source) {
  const invalid = message => { throw new Error(message); };
  if (typeof source !== 'string' || !source.trim() || source.length > 640) invalid('程序必须为 1–640 字符。');
  const lines = source.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length > 10) invalid('程序至多 10 条指令。');
  return lines.map((line, i) => {
    const fail = () => invalid('第 ' + (i + 1) + ' 条指令不符合战术语法。');
    const match = /^(ALWAYS|WHEN (.+)) DO ([a-z]+)(?: ([a-z]+))?$/.exec(line);
    if (!match) fail();
    const [, , test, action, selector] = match;
    if (targeted.includes(action) ? !selectors.includes(selector) : !actions.includes(action) || selector) fail();
    if (!test && i !== lines.length - 1) fail();
    const terms = test ? test.split(' AND ') : [];
    if (terms.length > 2) fail();
    const conditions = terms.map(term => {
      const m = /^([a-z.]+) (<=|>=|<|>|=) (0|[1-9][0-9]{0,2})$/.exec(term);
      if (!m || !fields.includes(m[1]) || Number(m[3]) > 100) fail();
      return [m[1], m[2], Number(m[3])];
    });
    return { line, rule: i + 1, conditions, action, selector };
  });
}

const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
const edge = p => Math.max(Math.abs(p.x - MID), Math.abs(p.z - MID));
const onPad = p => pads.some(q => !dist(p, q));
const limit = round => round < 6 ? 3 : round < 8 ? 2 : round < 10 ? 1 : 0;
const storm = (round, p) => round >= 12 ? 28 + (round - 12) * 14 : edge(p) > limit(round) ? 14 : 0;

function shuffle(items, rng) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function chooseStep(actor, entrants, destination, away) {
  const key = p => p.x + p.z * SIZE;
  const blocked = new Set(entrants.filter(p => p.hp && p !== actor).map(key));
  const adjacent = p => [[1, 0], [0, 1], [-1, 0], [0, -1]]
    .map(([dx, dz]) => ({ x: p.x + dx, z: p.z + dz }))
    .filter(q => q.x >= 0 && q.x < SIZE && q.z >= 0 && q.z < SIZE && !blocked.has(key(q)));
  if (away) return adjacent(actor).filter(p => dist(p, destination) > dist(actor, destination))
    .sort((a, b) => dist(b, destination) - dist(a, destination) || edge(a) - edge(b))[0];
  const goal = p => dist(p, destination) <= (blocked.has(key(destination)) ? 1 : 0);
  if (goal(actor)) return;
  const visited = new Set([key(actor)]);
  const queue = [{ p: actor }];
  for (const { p, step } of queue) {
    for (const q of adjacent(p)) {
      if (visited.has(key(q))) continue;
      if (goal(q)) return step ?? q;
      visited.add(key(q));
      queue.push({ p: q, step: step ?? q });
    }
  }
}

function decide(program, actor, entrants, round) {
  const rivals = entrants.filter(p => p.hp && p !== actor);
  const nearest = (a, b) => dist(a, actor) - dist(b, actor);
  const targets = {
    nearest: [...rivals].sort(nearest)[0],
    weakest: [...rivals].sort((a, b) => a.hp - b.hp || nearest(a, b))[0],
    strongest: [...rivals].sort((a, b) => b.hp - a.hp || nearest(a, b))[0],
  };
  for (const { line, rule, conditions, action, selector } of program) {
    const target = targets[selector ?? 'nearest'], range = dist(actor, target);
    const view = { hp: actor.hp, energy: actor.energy, range, 'enemy.hp': target.hp, edge: edge(actor), pad: Number(onPad(actor)), round };
    if (!conditions.every(([field, op, value]) => compare[op](view[field], value))) continue;
    const evidence = conditions.map(([field]) => [field, view[field]]);
    const info = { action, line, rule, evidence };
    if (action === 'strike' && range === 1 || action === 'shot' && range <= 3 && actor.energy >= 3) return { ...info, target: target.id };
    if (action === 'repair' && round < 10 && actor.hp < MAX_HP && onPad(actor)) return info;
    if (action === 'fortify') return info;
    if (action === 'center' || action === 'pursue' || action === 'retreat') {
      const step = chooseStep(actor, entrants, action === 'center' ? { x: MID, z: MID } : target, action === 'retreat');
      if (step) return { ...info, ...step, ...(selector ? { target: target.id } : {}) };
    }
  }
  return { action: 'fortify', rule: null, line: null, evidence: [] };
}

export function runCodeMatch({ seed, programs = builtinPrograms, ranked = programs === builtinPrograms }) {
  const rng = seededRng(seed);
  const spawn = shuffle([[0, 0], [3, 0], [6, 1], [5, 6], [0, 5]], rng);
  const entrants = codePlayers.map((id, i) => ({
    id, x: spawn[i][0], z: spawn[i][1], hp: MAX_HP, energy: 3, shield: false, kos: 0, place: null,
  }));
  const scripts = codePlayers.map(id => {
    const source = programs[id];
    return { id, controller: (programs === builtinPrograms ? 'builtin:' : 'submitted:') + id, source, rules: compileProgram(source) };
  });
  const snapshot = () => entrants.map(p => ({ ...p }));
  const initial = { entrants: snapshot(), round: 0, safeRadius: 3 };
  const beats = [];
  let remaining = entrants.length;
  for (let round = 1; remaining > 1; round++) {
    for (const actor of shuffle(entrants, rng)) {
      if (!actor.hp) continue;
      actor.energy = Math.min(MAX_ENERGY, actor.energy + 1);
      const move = decide(scripts.find(p => p.id === actor.id).rules, actor, entrants, round);
      const events = [];
      const damage = (target, amount, by) => {
        target.hp = Math.max(0, target.hp - amount);
        events.push({ type: by ? 'hit' : 'storm', target: target.id, damage: amount });
        if (!target.hp) {
          target.place = remaining--;
          if (by) actor.kos++;
          events.push({ type: 'elimination', target: target.id, by: by ? actor.id : null });
        }
      };
      if (move.action === 'strike' || move.action === 'shot') {
        const target = entrants.find(p => p.id === move.target);
        if (move.action === 'shot') actor.energy -= 3;
        damage(target, (move.action === 'shot' ? 25 : 32) - (target.shield ? 14 : 0), true);
        target.shield = false;
      } else if (move.action === 'repair') {
        actor.hp = Math.min(MAX_HP, actor.hp + 24);
      } else if (move.action === 'fortify') {
        actor.energy = Math.min(MAX_ENERGY, actor.energy + 2);
        actor.shield = true;
      } else {
        actor.x = move.x;
        actor.z = move.z;
      }
      if (remaining > 1 && storm(round, actor)) damage(actor, storm(round, actor), false);
      if (remaining === 1) entrants.find(p => p.hp).place = 1;
      beats.push({ actor: actor.id, move, events, entrants: snapshot(), round, safeRadius: limit(round) });
      if (remaining === 1) break;
    }
  }
  const ranking = [...entrants].sort((a, b) => a.place - b.place).map(p => ({
    id: p.id, controller: scripts.find(s => s.id === p.id).controller, place: p.place, kos: p.kos, points: points[p.place - 1] + 2 * p.kos,
  }));
  return { event: 'code', seed, size: SIZE, ranked, beatMs: 770, pads: pads.map(p => ({ ...p })),
    initial, beats, ranking, winner: ranking[0].id, programs: scripts.map(({ id, controller, source }) => ({ id, controller, source })) };
}
