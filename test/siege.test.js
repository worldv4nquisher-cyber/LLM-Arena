import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createSiegeController, runSiege, siegeRoster } from '../siege-match.js';
import { createLadder } from '../fight-ladder.js';
import { createArena } from '../server.js';

const seed = 71;
const players = ['gpt', 'claude'];
const play = (lineup = players) => runSiege({ players: lineup, controllers: lineup.map(id => createSiegeController(id, seed)), seed });

test('built-in players swap roles and earn scores only through resolved decisions', async () => {
  const replay = await play();
  assert.deepEqual(replay, await play());
  const deepseekMatch = await play(['gemini', 'deepseek']);
  assert.notDeepEqual(replay.scores, deepseekMatch.scores);
  assert.equal(deepseekMatch.beats.find(b => b.actor === 1 && b.phase === 'attack' && b.turn === 1)?.action.kind, 'scan');
  const builds = replay.beats.filter(b => b.phase === 'build');
  assert.deepEqual(builds.map(b => b.round), [1, 2]);
  assert.equal(builds[0].before.defender, builds[1].before.attacker);
  assert.equal(builds[1].before.defender, builds[0].before.attacker);
  assert.ok(builds.every(b => b.after.towers.reduce((sum, t) => sum + t.shield, 0) === 24));
  assert.ok(replay.beats.some(b => b.action.breach));
  const scores = [0, 0];
  for (const beat of replay.beats) {
    assert.ok(beat.reason);
    assert.deepEqual(beat.before.scores, scores);
    if (beat.action.kind === 'pulse') scores[beat.actor] += beat.action.damage + (beat.action.breach ? 12 : 0);
    assert.deepEqual(beat.after.scores, scores);
  }
  assert.deepEqual(replay.scores, scores);
  assert.equal(replay.winner, scores[0] === scores[1] ? null : Number(scores[1] > scores[0]));
  assert.ok((await play(['grok', 'gemini'])).beats.every(b => b.action.kind !== 'foul'));
  assert.equal(siegeRoster.length, 5);
});

test('attacker scouts hidden shields through the turn contract; timeout and illegal move cost points', async () => {
  const attacks = [];
  const replay = await runSiege({
    players, seed, deadlines: { normal: 30 },
    controllers: players.map(id => ({
      id, decideSiege(view) {
        assert.equal(view.you.id, id);
        if (view.phase === 'build') return { move: 'even', reason: '均布护盾' };
        if (view.phase === 'defend') return { move: 'hold', reason: '保持位置' };
        attacks.push(view);
        if (view.turn === 1) return { move: 'scan', reason: '读取护盾' };
        if (view.turn === 2) return { move: 'not-legal', reason: '无效' };
        if (view.turn === 3) return new Promise(() => {});
        return { move: 'pulse-0', reason: '集中火力' };
      },
    })),
  });
  assert.ok(attacks.filter(v => v.turn === 1).every(v => v.towers.every(t => !Object.hasOwn(t, 'shield'))));
  assert.ok(attacks.filter(v => v.turn === 2).every(v => v.towers.every(t => t.shield === 8)));
  const fouls = replay.beats.filter(b => b.action.kind === 'foul');
  assert.equal(fouls.length, 4);
  assert.equal(fouls.filter(b => b.action.name.includes('超时')).length, 2);
  assert.ok(fouls.every(b => b.before.scores[b.actor] - b.after.scores[b.actor] === 6));
  assert.deepEqual(replay.mistakes, [2, 2]);
});

test('siege route completes a match and feeds the existing league and ladder separately', async t => {
  const ladder = createLadder({ path: null });
  const server = createArena({ env: {}, ladder, league: { path: null, autostart: false } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async path => (await fetch(base + path)).json();
  const post = body => fetch(base + '/api/siege', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.match(await (await fetch(base + '/siege')).text(), /攻防赛/);
  const home = await (await fetch(base)).text();
  assert.match(home, /href="\/siege"/);
  assert.match(home, /href="\/siege">攻防赛积分榜[^<]*<\/a><\/h3><div id="league-siege"/);
  assert.match(home, /href="\/siege#siege-standings">攻防赛天梯[^<]*<\/a><\/h3><div id="ladder-siege"/);
  assert.equal((await post({ players: ['gpt', 'gpt'] })).status, 400);
  assert.equal((await post({ players: ['gpt', 'openai:test'] })).status, 400);
  const reply = await post({ players, seed });
  assert.equal(reply.status, 202);
  const { id } = await reply.json();
  assert.equal((await fetch(base + '/api/royale/' + id)).status, 404);
  let job;
  for (let i = 0; i < 60; i++) {
    job = await get('/api/siege/' + id);
    if (job.status !== 'running') break;
    await delay(10);
  }
  assert.equal(job.status, 'done');
  assert.deepEqual(job.replay, await play());
  const league = (await get('/api/league')).siege;
  const controllers = await get('/api/ladder/siege');
  assert.equal(league.length, 2);
  assert.equal(controllers.length, 2);
  job.replay.players.forEach((player, i) => {
    const won = Number(job.replay.winner === i), drew = Number(job.replay.winner === null);
    assert.deepEqual(league.find(row => row.id === player), {
      id: player, played: 1, wins: won, draws: drew, losses: 1 - won - drew, score: job.replay.scores[i], points: 3 * won + drew, winRate: won,
    });
    assert.equal(controllers.find(row => row.id === 'builtin:' + player).score, job.replay.scores[i]);
  });
  assert.deepEqual(await get('/api/ladder'), []);
  assert.deepEqual(await get('/api/ladder/royale'), []);
});
