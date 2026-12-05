import { fighters } from './public/fight-engine.js';
import { seededRng } from './public/strategy-rules.js';
import { invoke } from './fight-match.js';

export const siegeRoster = fighters.map(fighter => fighter.id);
export const siegeRules = '双方轮流守城。守方配置三座塔的护盾，再逐回合加固或修复。攻方可以侦察护盾、发射脉冲或蓄能；塔倒塌后不能修复。每点实际伤害得一分，拆塔加十二分，违规或超时扣六分。换边后总分更高者胜。所有行动仅改变虚构赛场的数值。';
const gates = ['晨星', '棱镜', '天穹'];
const layouts = [
  { id: 'even', name: '均衡阵列', shields: [8, 8, 8] },
  ...gates.map((name, gate) => ({ id: 'focus-' + gate, name: '重装' + name, shields: gates.map((_, i) => i === gate ? 18 : 3) })),
];
const maxHp = 24;
const turns = 5;

export function createSiegeController(id, seed) {
  const random = seededRng((seed + 31 * siegeRoster.indexOf(id)) >>> 0);
  const styles = {
    gpt: { layout: 'even', scan: true, charge: false },
    claude: { layout: 'focus-1', scan: true, repair: true },
    gemini: { layout: 'focus-0', charge: true },
    deepseek: { layout: 'even', scan: true, charge: true, repair: true },
    grok: { layout: 'focus-2', rush: true },
  };
  const style = styles[id];
  return {
    id: 'builtin:' + id,
    mode: 'builtin',
    async decideSiege(view) {
      const { phase, towers, legalMoves, charge, turn } = view;
      const pick = (move, reason) => ({ move, reason });
      if (phase === 'build') return pick(style.layout, style.layout === 'even' ? '均布护盾，避免出现明显短板' : '将护盾集中到主塔，保留反制空间');
      const available = towers.filter(t => t.hp > 0).map(t => ({ ...t, bias: random() * 3 }));
      if (phase === 'defend') {
        const repairs = available.filter(t => legalMoves.some(m => m.id === 'repair-' + t.id));
        if (repairs.length && (style.repair || turn > 3)) {
          const target = repairs.sort((a, b) => a.hp - b.hp)[0];
          return pick('repair-' + target.id, '先恢复受损塔，争取撑过下一轮');
        }
        const shield = available.filter(t => legalMoves.some(m => m.id === 'shield-' + t.id))
          .sort((a, b) => a.hp + a.shield + a.bias - b.hp - b.shield - b.bias)[0];
        return shield ? pick('shield-' + shield.id, '护住最薄弱的塔，分散对手火力') : pick('hold', '保留护盾阵型，等待对手出招');
      }
      const [target] = available.sort((a, b) =>
        (a.hp + (style.rush ? 0 : a.shield ?? 7) + a.bias) - (b.hp + (style.rush ? 0 : b.shield ?? 7) + b.bias));
      if (style.scan && !charge && turn === 1) return pick('scan', '先读取三座塔的护盾分布');
      if (style.charge && !charge && turn < turns && target.hp > 10) return pick('charge', '积蓄能量，下一发脉冲集中爆发');
      return pick('pulse-' + target.id, charge ? '释放蓄能脉冲，打穿当前塔位' : '集中火力争取拿下当前塔位');
    },
  };
}

export async function runSiege({ players, controllers, seed, deadlines, onProgress }) {
  if (players?.length !== 2 || new Set(players).size !== 2 || !players.every(id => siegeRoster.includes(id)) ||
    controllers?.length !== 2 || !controllers.every(c => typeof c?.decideSiege === 'function')) {
    throw new Error('Two different fighters and two siege controllers required');
  }
  const limits = { normal: 15000, quick: 5000, ...deadlines };
  if (![limits.normal, limits.quick].every(n => Number.isFinite(n) && n > 0)) throw new Error('Invalid referee deadlines');
  const signal = new AbortController().signal;
  const scores = [0, 0], mistakes = [0, 0], beats = [];
  const first = Number(seededRng(seed)() >= 0.5);
  for (let round = 1; round <= 2; round++) {
    const defender = round === 1 ? first : 1 - first, attacker = 1 - defender;
    const towers = gates.map((name, id) => ({ id, name, hp: maxHp, shield: 0 }));
    let budget = 4, charge = false, scanned = false;
    const snapshot = () => ({ round, defender, attacker, towers: towers.map(t => ({ ...t })), scores: [...scores], charge });
    async function decide(actor, phase, turn, legalMoves, apply) {
      const before = snapshot();
      const view = {
        event: 'siege', seed, rules: siegeRules, round, turn, phase, players, scores,
        you: { id: players[actor], role: actor === defender ? 'defender' : 'attacker' },
        towers: towers.map(({ shield, ...tower }) => actor === defender || scanned ? { ...tower, shield } : tower),
        ...(actor === defender ? { budget } : { charge }),
        legalMoves, output: { move: 'legalMoves 中的 id', reason: '1–40 字的赛场意图' },
      };
      const { result, error } = await invoke(controllers[actor], 'decideSiege', view, limits, signal);
      const move = legalMoves.find(m => m.id === result?.move);
      const valid = move && typeof result.reason === 'string' && result.reason.trim().length > 0 && result.reason.length <= 40;
      let action;
      if (valid) action = { ...move, ...apply(move) };
      else {
        scores[actor] -= 6;
        mistakes[actor]++;
        action = { kind: 'foul', name: error === 'timeout' ? '决策超时 · 扣 6 分' : '无效决策 · 扣 6 分' };
      }
      beats.push({ round, turn, phase, actor, before, after: snapshot(), action, reason: valid ? result.reason.trim() : null });
      onProgress?.({ round, turn, phase });
    }
    await decide(defender, 'build', 0, layouts.map(({ id, name }) => ({ id, name, kind: 'build' })), move => {
      layouts.find(l => l.id === move.id).shields.forEach((shield, i) => { towers[i].shield = shield; });
    });
    for (let turn = 1; turn <= turns && towers.some(t => t.hp > 0); turn++) {
      await decide(attacker, 'attack', turn, [
        ...towers.filter(t => t.hp > 0).map(t => ({ id: 'pulse-' + t.id, name: '脉冲打击 · ' + t.name, kind: 'pulse', target: t.id })),
        ...(!scanned ? [{ id: 'scan', name: '扫描护盾', kind: 'scan' }] : []),
        ...(!charge ? [{ id: 'charge', name: '脉冲蓄能', kind: 'charge' }] : []),
      ], move => {
        if (move.kind === 'scan') scanned = true;
        if (move.kind === 'charge') charge = true;
        if (move.kind === 'pulse') {
          const tower = towers[move.target], power = charge ? 32 : 19;
          const absorbed = Math.min(tower.shield, power);
          const damage = Math.min(tower.hp, power - absorbed);
          tower.shield -= absorbed;
          tower.hp -= damage;
          charge = false;
          const breach = tower.hp === 0;
          scores[attacker] += damage + (breach ? 12 : 0);
          return { absorbed, damage, breach };
        }
      });
      if (turn === turns || towers.every(t => t.hp === 0)) break;
      await decide(defender, 'defend', turn, [
        { id: 'hold', name: '维持阵列', kind: 'hold' },
        ...towers.filter(t => budget > 0 && t.hp > 0 && t.shield < 18).map(t => ({ id: 'shield-' + t.id, name: '加固 · ' + t.name, kind: 'shield', target: t.id })),
        ...towers.filter(t => budget > 1 && t.hp > 0 && t.hp < maxHp).map(t => ({ id: 'repair-' + t.id, name: '修复 · ' + t.name, kind: 'repair', target: t.id })),
      ], move => {
        if (move.kind === 'shield') {
          budget--;
          const tower = towers[move.target];
          tower.shield = Math.min(18, tower.shield + 7);
        }
        if (move.kind === 'repair') {
          budget -= 2;
          const tower = towers[move.target];
          tower.hp = Math.min(maxHp, tower.hp + 9);
        }
      });
    }
  }
  const winner = scores[0] === scores[1] ? null : Number(scores[1] > scores[0]);
  return { event: 'siege', seed, players, controllers: controllers.map(c => c.id), beats, scores, mistakes, winner };
}
