import { fighters } from './fight-engine.js';
import { node, royaleTable, symbols } from './league-ui.js';

const $ = id => document.getElementById(id);
const name = id => fighters.find(f => f.id === id)?.name ?? id;
const start = $('start'), pause = $('pause'), replayButton = $('replay');
const stageSize = 7;
const rehearsal = {
  size: stageSize, pads: [{ x: 1, z: 3 }, { x: 5, z: 3 }],
  entrants: fighters.map((f, i) => {
    const [x, z] = [[1, 2], [3, 1], [5, 2], [2, 5], [4, 5]][i];
    return { id: f.id, x, z, hp: 100, energy: 3, shield: false };
  }),
  round: 0, safeRadius: 3,
};
const prelude = 2000;
const roster = new Map(), tags = new Map();
let scene, replay, index = -1, elapsed = 0, last, playing = false, loading = false;
let watched = null, current = rehearsal, camera = 'broadcast';

for (const f of fighters) {
  const tag = node('span', f.name, 'tag');
  tag.style.setProperty('--fighter', f.color);
  $('tags').append(tag);
  tags.set(f.id, tag);
  const button = node('button', undefined, 'fighter');
  button.style.setProperty('--fighter', f.color);
  button.setAttribute('aria-pressed', 'false');
  button.append(node('span', symbols[f.id], 'emblem'));
  const info = node('span'), meters = node('span', undefined, 'meters');
  const hp = node('progress', undefined, 'hp'), energy = node('progress', undefined, 'energy');
  hp.max = 100;
  energy.max = 6;
  hp.setAttribute('aria-label', f.name + '生命值');
  energy.setAttribute('aria-label', f.name + '能量');
  meters.append(hp, energy);
  info.append(node('strong', f.name), meters);
  const points = node('span', '', 'points');
  button.append(info, points);
  button.disabled = true;
  button.addEventListener('click', () => {
    watched = watched === f.id ? null : f.id;
    monitor(current, replay?.beats[index]);
  });
  $('roster').append(button);
  roster.set(f.id, { button, hp, energy, points });
}

function fallback(event) {
  event?.preventDefault();
  scene?.resize.disconnect();
  scene = null;
  $('world').hidden = $('tags').hidden = true;
  $('fallback').hidden = false;
  for (const button of cameraButtons) button.disabled = true;
  drawGrid(current);
}

function drawGrid(state) {
  const grid = $('fallback-grid'), { size, pads } = replay ?? rehearsal;
  grid.style.setProperty('--board-size', size);
  const tiles = [];
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const f = state.entrants.find(f => f.hp && f.x === x && f.z === z);
    const pad = pads.some(p => p.x === x && p.z === z);
    const tile = node('span', f ? name(f.id) : pad ? '+' : '', 'tile');
    if (f) tile.style.setProperty('--fighter', fighters.find(p => p.id === f.id).color);
    const mid = (size - 1) / 2;
    tile.classList.toggle('danger', state.round >= 12 || Math.max(Math.abs(x - mid), Math.abs(z - mid)) > state.safeRadius);
    tiles.push(tile);
  }
  grid.replaceChildren(...tiles);
}

const cameraButtons = document.querySelectorAll('[data-camera]');
for (const button of cameraButtons) button.addEventListener('click', () => {
  camera = button.dataset.camera;
  if (scene) scene.mode = camera;
  for (const mode of cameraButtons) mode.setAttribute('aria-pressed', String(mode === button));
});
async function loadScene() {
  try {
    const { CodeScene } = await import('./code-scene.js');
    scene = new CodeScene($('world'), fighters, rehearsal, fallback);
    scene.mode = camera;
  } catch {
    fallback();
  }
}

function monitor(state, beat, champion) {
  $('alive').textContent = String(state.entrants.filter(p => p.hp).length).padStart(2, '0') + ' / 05';
  const owner = watched ?? champion ?? beat?.actor ?? replay?.programs[0].id;
  const program = replay?.programs.find(p => p.id === owner);
  for (const p of state.entrants) {
    const { button, hp, energy, points } = roster.get(p.id);
    hp.value = p.hp;
    energy.value = p.energy;
    points.textContent = p.place ? '第 ' + p.place + ' 名' : p.hp + ' HP' + (p.shield ? ' ◇' : '');
    button.toggleAttribute('data-out', !p.hp);
    button.setAttribute('aria-pressed', String(p.id === owner));
    tags.get(p.id).classList.toggle('active', p.id === beat?.actor);
  }
  if (!program) return;
  $('program-owner').textContent = name(owner) + (watched ? ' · 固定' : ' · 跟随');
  const lines = program.source.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((line, i) => {
    const row = node('code', undefined, beat?.actor === owner && beat.move.rule === i + 1 ? 'fired' : '');
    row.append(node('span', String(i + 1).padStart(2, '0'), 'line-number'), document.createTextNode(line));
    return row;
  });
  $('program-lines').replaceChildren(...lines);
}

function describe(beat, before) {
  const { actor, move, events } = beat;
  const n = name(actor), target = name(move.target);
  const damage = events.find(e => e.type === 'hit')?.damage;
  const storm = events.find(e => e.type === 'storm');
  const knockouts = events.filter(e => e.type === 'elimination');
  const at = move.x === undefined ? '' : '（' + String.fromCharCode(65 + move.x) + (move.z + 1) + '）';
  const observed = beat.entrants.find(p => p.id === actor);
  const lastHp = before.entrants.find(p => p.id === actor).hp;
  const action = {
    strike: n + ' 贴身打击 ' + target + '，伤害 ' + damage,
    shot: n + ' 对 ' + target + ' 发射能量弹，伤害 ' + damage,
    pursue: n + ' 向 ' + target + ' 逼近' + at,
    retreat: n + ' 拉开与 ' + target + ' 的距离' + at,
    center: n + ' 转向棋盘中心' + at,
    fortify: n + ' 架盾并充能',
    repair: n + ' 启动维修站，恢复 ' + (observed.hp + (storm?.damage ?? 0) - lastHp) + ' HP',
  }[move.action];
  return action + (storm ? '；风暴伤害 ' + storm.damage : '') +
    knockouts.map(e => '；' + name(e.target) + ' 出局').join('') + '。';
}

async function json(url, options) {
  const response = await fetch(url, options);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}

function standings() {
  json('/api/league').then(data => $('code-league').replaceChildren(royaleTable(data.code, name, '选手', '暂无代码战绩。')))
    .catch(() => { $('code-league').textContent = '联赛暂不可用。'; });
  json('/api/ladder/code').then(rows => $('code-ladder').replaceChildren(royaleTable(rows, id => name(id.replace(/^builtin:/, '')) + ' · 内置代码', '控制器', '暂无代码战绩。')))
    .catch(() => { $('code-ladder').textContent = '天梯暂不可用。'; });
}

function begin() {
  index = -1;
  elapsed = 0;
  last = undefined;
  playing = true;
  watched = null;
  current = replay.initial;
  start.disabled = true;
  pause.disabled = false;
  pause.textContent = 'Ⅱ 暂停';
  replayButton.disabled = true;
  $('victory').hidden = true;
  $('match-status').textContent = '程序就绪';
  $('round-label').textContent = 'ROUND —';
  $('zone').textContent = '警戒区 · 7 × 7';
  $('beat-label').textContent = '战术解说 · 编译完成';
  $('call').textContent = '五份程序已锁定，裁判即将依次执行各选手的第一条可用指令。';
  $('evidence').hidden = true;
  $('feed').replaceChildren(node('li', '五份程序已提交 · 种子 ' + replay.seed));
  monitor(current);
  if (!scene) drawGrid(current);
}

function finish() {
  playing = false;
  start.disabled = false;
  pause.disabled = true;
  replayButton.disabled = false;
  $('match-status').textContent = '比赛结束';
  $('call').textContent = name(replay.winner) + ' 的程序最后存活，赢得本场比赛。';
  $('winner').textContent = name(replay.winner);
  $('victory').hidden = false;
  $('evidence').hidden = true;
  monitor(current, null, replay.winner);
  standings();
}

function showBeat(beat, before, i) {
  const call = describe(beat, before);
  const line = beat.move.line ?? '无可用指令 → fortify';
  const evidence = beat.move.evidence.map(([field, value]) => field + ':' + value).join('  ');
  $('match-status').textContent = '战斗进行中';
  $('round-label').textContent = 'ROUND ' + String(beat.round).padStart(2, '0');
  $('beat-label').textContent = '战术解说 · 第 ' + (i + 1) + ' 拍';
  $('call').textContent = call;
  $('evidence').hidden = false;
  $('evidence').textContent = line + (evidence ? '  [' + evidence + ']' : '');
  const feed = $('feed');
  if (beat.safeRadius !== before.safeRadius) feed.prepend(node('li', '警戒圈收缩 · 安全区 ' + (beat.safeRadius * 2 + 1) + ' × ' + (beat.safeRadius * 2 + 1)));
  if (beat.round === 12 && before.round !== 12) feed.prepend(node('li', '风暴覆盖全场 · 不再有安全格'));
  feed.prepend(node('li', call));
  while (feed.childElementCount > 8) feed.lastElementChild.remove();
  const width = beat.safeRadius * 2 + 1;
  $('zone').textContent = beat.round >= 12 ? '全场风暴' : '警戒区 · ' + width + ' × ' + width;
  monitor(current, beat);
  if (!scene) drawGrid(current);
}

function frame(now) {
  const time = now / 1000;
  if (replay && playing && !document.hidden) elapsed += Math.min(100, now - (last ?? now)) * Number($('speed').value);
  last = now;
  let beat, before = current, progress = 1, winner;
  if (replay) {
    const duration = prelude + replay.beatMs * replay.beats.length;
    $('timeline').value = Math.min(1, elapsed / duration);
    if (elapsed >= prelude) {
      const i = Math.min(replay.beats.length - 1, Math.floor((elapsed - prelude) / replay.beatMs));
      beat = replay.beats[i];
      before = replay.beats[i - 1] ?? replay.initial;
      progress = Math.min(1, (elapsed - prelude - i * replay.beatMs) / replay.beatMs);
      if (i !== index) {
        index = i;
        current = beat;
        showBeat(beat, before, i);
      }
      if (elapsed >= duration) {
        if (playing) finish();
        beat = undefined;
        before = current;
        winner = replay.winner;
      }
    }
  }
  if (scene) scene.render({ state: current, before, beat, progress, time, winner, tags });
  requestAnimationFrame(frame);
}

start.addEventListener('click', async () => {
  if (loading || playing) return;
  loading = start.disabled = true;
  replayButton.disabled = true;
  $('match-status').textContent = '编译中…';
  try {
    replay = await json('/api/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    for (const { button } of roster.values()) button.disabled = false;
    begin();
  } catch (error) {
    $('match-status').textContent = '比赛未能启动';
    $('call').textContent = error.message || '请重试。';
    start.disabled = false;
    replayButton.disabled = !replay;
  } finally {
    loading = false;
  }
});
pause.addEventListener('click', () => {
  playing = !playing;
  pause.textContent = playing ? 'Ⅱ 暂停' : '▶ 继续';
});
replayButton.addEventListener('click', begin);
monitor(current);
standings();
loadScene();
requestAnimationFrame(frame);
