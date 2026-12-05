import { fighters } from './fight-engine.js';
import { fighter, node } from './league-ui.js';
import { SiegeScene } from './siege-scene.js';

const $ = suffix => document.getElementById('siege-' + suffix);
const selects = [$('player-a'), $('player-b')];
const { matches: reducedMotion } = matchMedia('(prefers-reduced-motion: reduce)');
const beatMs = reducedMotion ? 700 : 1250;
const initial = { round: 1, defender: 0, attacker: 1, scores: [0, 0], towers: ['晨星', '棱镜', '天穹'].map(name => ({ name, hp: 24, shield: 0 })) };
let players = ['gpt', 'claude'], state = initial, scene, overhead = false;
let replay, playing = false, elapsed = 0, beatIndex = -1, previousTime, effect;

selects.forEach((select, i) => {
  fighters.forEach(f => {
    const option = node('option', f.name);
    option.value = f.id;
    select.append(option);
  });
  select.value = players[i];
  select.addEventListener('change', () => {
    players = selects.map(s => s.value);
    selects.forEach((s, n) => { for (const option of s.options) option.disabled = option.value === players[1 - n]; });
    renderScore(initial, false);
    effect = undefined;
    if (replay) {
      replay = undefined;
      $('replay').disabled = true;
      $('progress').value = 0;
      $('status').textContent = '赛前待命';
    }
  });
});
selects.forEach((s, i) => { for (const option of s.options) option.disabled = option.value === players[1 - i]; });

const towerRows = initial.towers.map(({ name }) => {
  const row = node('div', undefined, 'siege-tower'), status = node('small'), bar = node('meter');
  bar.max = 24;
  bar.setAttribute('aria-label', name + '耐久');
  row.append(node('b', name + '塔'), status, bar);
  $('towers').append(row);
  return { status, bar };
});

function renderScore(next, inMatch) {
  state = next;
  ['a', 'b'].forEach((side, i) => {
    $('score-' + side).textContent = String(state.scores[i]).padStart(2, '0');
    $('role-' + side).textContent = inMatch ? state.defender === i ? '守方 · 构筑' : '攻方 · 破阵' : '待命';
  });
  $('round').textContent = '第 ' + state.round + ' / 2 局';
  state.towers.forEach((tower, i) => {
    towerRows[i].bar.value = tower.hp;
    towerRows[i].status.textContent = tower.hp ? `耐久 ${tower.hp} · 护盾 ${tower.shield}` : '已击破';
  });
}
renderScore(initial, false);

function noScene() {
  scene = undefined;
  $('world').replaceChildren();
  $('fallback').hidden = false;
  $('camera').disabled = true;
}
try { scene = new SiegeScene($('world'), fighters, noScene); } catch { noScene(); }
$('camera').addEventListener('click', () => {
  overhead = !overhead;
  $('camera').textContent = overhead ? '导播视角' : '俯瞰视角';
  $('camera').setAttribute('aria-pressed', String(overhead));
});

async function json(path, init) {
  const response = await fetch(path, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败。');
  return data;
}
function standings(rows, league) {
  if (!rows.length) return node('p', '暂无攻防赛战绩。');
  const table = node('table'), head = node('thead'), labels = node('tr'), body = node('tbody');
  ['名次', league ? '选手' : '控制器', '场次', '胜', '平', league ? '积分' : '胜率'].forEach(label => labels.append(node('th', label)));
  head.append(labels);
  rows.forEach((row, i) => {
    const tr = node('tr');
    const name = league ? fighter(row.id).name : row.id.startsWith('builtin:') ? '内置 · ' + fighter(row.id.slice(8)).name : row.id;
    [i + 1, name, row.played, row.wins, row.draws, league ? row.points : Math.round(row.winRate * 100) + '%'].forEach(value => tr.append(node('td', value)));
    body.append(tr);
  });
  table.append(head, body);
  return table;
}
function refreshStandings() {
  for (const league of [true, false]) {
    const target = $(league ? 'league' : 'ladder');
    json(league ? '/api/league' : '/api/ladder/siege')
      .then(data => target.replaceChildren(standings(league ? data.siege ?? [] : data, league)))
      .catch(() => { target.textContent = '暂不可用。'; });
  }
}
refreshStandings();

function startPlayback() {
  playing = true;
  elapsed = 0;
  beatIndex = -1;
  effect = undefined;
  $('pause').disabled = false;
  $('pause').textContent = '暂停';
  $('replay').disabled = true;
  $('start').disabled = true;
  selects.forEach(s => { s.disabled = true; });
  $('feed').replaceChildren();
}
function describeBeat(beat) {
  const actor = fighter(players[beat.actor]).name;
  const { action } = beat;
  const headline = action.kind === 'pulse'
    ? `${action.name} · 伤害 ${action.damage}${action.absorbed ? ' / 护盾吸收 ' + action.absorbed : ''}${action.breach ? ' / 击破 +12' : ''}`
    : action.name;
  const change = beat.phase === 'build' ? beat.round === 2 ? '攻守互换！' : '开局构筑！' : '';
  const line = `${change}${actor}：${headline}`;
  $('status').textContent = beat.phase === 'build' && beat.round === 2 ? '攻守互换' : '对局进行中';
  $('turn').textContent = `解说席 · 第 ${beat.round} 局 / ${beat.phase === 'build' ? '构筑' : '回合 ' + beat.turn}`;
  $('line').textContent = line;
  $('intent').textContent = beat.reason ? '策略意图：' + beat.reason : '';
  $('intent').hidden = !beat.reason;
  $('feed').prepend(node('li', `第 ${beat.round} 局 · ${line}${beat.reason ? '｜' + beat.reason : ''}`));
}
function finish() {
  playing = false;
  effect = undefined;
  $('status').textContent = '比赛结束';
  $('turn').textContent = '解说席 · FINAL';
  const result = replay.winner === null ? '双方战平' : fighter(players[replay.winner]).name + ' 获胜';
  $('line').textContent = `${result}！最终比分 ${replay.scores.join(' : ')}。`;
  $('intent').hidden = true;
  $('pause').disabled = true;
  $('replay').disabled = false;
  $('start').disabled = false;
  selects.forEach(s => { s.disabled = false; });
  refreshStandings();
}
function frame(now) {
  if (playing) {
    elapsed += Math.min(now - (previousTime ?? now), 100);
    const index = Math.min(Math.floor(elapsed / beatMs), replay.beats.length - 1);
    for (; beatIndex < index;) {
      effect = replay.beats[++beatIndex];
      renderScore(effect.after, true);
      describeBeat(effect);
    }
    $('progress').value = elapsed / (replay.beats.length * beatMs);
    if (elapsed >= replay.beats.length * beatMs) finish();
  }
  previousTime = now;
  scene?.render(reducedMotion ? 0 : now / 1000, players, state, reducedMotion ? undefined : effect, (elapsed - beatIndex * beatMs) / (beatMs * .84), overhead);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
$('pause').addEventListener('click', () => {
  playing = !playing;
  $('pause').textContent = playing ? '暂停' : '继续';
  $('status').textContent = playing ? '对局进行中' : '比赛暂停';
});
$('replay').addEventListener('click', startPlayback);
$('start').addEventListener('click', async () => {
  $('start').disabled = true;
  $('replay').disabled = true;
  selects.forEach(s => { s.disabled = true; });
  $('status').textContent = '正在准备比赛';
  try {
    const { id } = await json('/api/siege', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ players }) });
    const until = Date.now() + 6 * 60 * 1000;
    while (Date.now() < until) {
      const job = await json('/api/siege/' + encodeURIComponent(id));
      if (job.status === 'done') {
        replay = job.replay;
        startPlayback();
        return;
      }
      if (job.status === 'error') throw new Error(job.error);
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    throw new Error('等待比赛超时，请重试。');
  } catch (error) {
    $('start').disabled = false;
    $('replay').disabled = !replay;
    selects.forEach(s => { s.disabled = false; });
    $('status').textContent = '无法开赛';
    $('line').textContent = error.message;
  }
});
