import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtinPrograms, codePlayers, codeTask, compileProgram, runCodeMatch } from '../code-match.js';
import { createLadder } from '../fight-ladder.js';
import { createArena } from '../server.js';

test('tactical programs are bounded rules, not executable JavaScript', () => {
  for (const id of codePlayers) {
    assert.ok(compileProgram(builtinPrograms[id]).length > 1);
    assert.ok(compileProgram(codeTask(id).example).length > 1);
  }
  for (const bad of [
    'while(true){}', 'ALWAYS DO shot constructor', 'WHEN hp > 101 DO repair',
    'WHEN hp < 50 AND pad = 1 AND energy > 2 DO repair', 'WHEN __proto__ = 0 DO center',
    'ALWAYS DO fortify\nALWAYS DO center', 'WHEN hp > 0 DO center\n'.repeat(11),
    ' '.repeat(641) + 'ALWAYS DO fortify',
  ]) assert.throws(() => compileProgram(bad));
});

test('five solo programs determine legal moves, eliminations and a deterministic winner', () => {
  const seed = 71;
  const replay = runCodeMatch({ seed });
  const campers = Object.fromEntries(codePlayers.map(id => [id, 'ALWAYS DO fortify']));
  const passive = runCodeMatch({ seed, programs: campers });
  assert.deepEqual(replay, runCodeMatch({ seed }));
  assert.equal(new Set(replay.programs.map(p => p.source)).size, 5);
  assert.notDeepEqual(replay.beats, passive.beats);
  assert.notDeepEqual(replay.ranking, passive.ranking);
  assert.ok(passive.beats.some(b => b.round >= 12 && b.events.some(e => e.type === 'storm')));
  assert.ok(passive.beats.length <= 16 * 5);
  assert.ok(replay.beats.some(b => b.events.some(e => e.type === 'hit')));
  assert.deepEqual(replay.ranking.map(r => r.place), [1, 2, 3, 4, 5]);
  assert.equal(replay.ranking[0].id, replay.winner);
  assert.equal(replay.beats.at(-1).entrants.filter(p => p.hp).length, 1);
  assert.equal(replay.beats.flatMap(b => b.events).filter(e => e.type === 'elimination').length, 4);
  for (const [i, row] of replay.ranking.entries()) assert.equal(row.points, [10, 7, 5, 3, 1][i] + 2 * row.kos);
  for (const [i, beat] of replay.beats.entries()) {
    const old = (replay.beats[i - 1] ?? replay.initial).entrants;
    const actor = old.find(p => p.id === beat.actor);
    const alive = beat.entrants.filter(p => p.hp);
    assert.ok(actor.hp);
    assert.ok(beat.entrants.every(p => p.hp >= 0 && p.hp <= 100 && p.energy >= 0 && p.energy <= 6));
    assert.equal(new Set(alive.map(p => p.x + ',' + p.z)).size, alive.length);
    if (beat.move.x !== undefined) assert.equal(Math.abs(actor.x - beat.move.x) + Math.abs(actor.z - beat.move.z), 1);
    if (beat.move.rule) assert.ok(builtinPrograms[actor.id].includes(beat.move.line));
  }
});

test('Code Warriors task, match, standings and persistence stay event-specific', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'code-standings-'));
  const path = join(dir, 'ladder.json');
  const ladder = createLadder({ path });
  const server = createArena({ env: {}, ladder, league: { autostart: false, path: null } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async url => (await fetch(base + url)).json();
  const post = input => fetch(base + '/api/code', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });

  for (const url of ['/', '/royale', '/code', '/code.css', '/code.js', '/code-scene.js']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 200);
    if (url === '/' || url === '/royale') assert.match(await response.text(), /href="\/code"/);
  }
  const { tasks } = await get('/api/code/task');
  assert.deepEqual(tasks.map(task => task.fighter), codePlayers);
  const invalid = await post({ programs: { ...builtinPrograms, gpt: '<script>' } });
  assert.equal(invalid.status, 400);
  const custom = await post({ seed: 71, programs: Object.fromEntries(tasks.map(task => [task.fighter, task.example])) });
  assert.equal(custom.status, 200);
  assert.equal((await custom.json()).ranked, false);
  assert.deepEqual(await get('/api/ladder/code'), []);

  const demo = await post({});
  assert.equal(demo.status, 200);
  const match = await demo.json();
  assert.equal(match.ranked, true);
  const rows = await get('/api/ladder/code'), league = await get('/api/league');
  assert.deepEqual(await createLadder({ path }).codeSnapshot(), rows);
  assert.equal(rows.find(r => r.wins).id, 'builtin:' + match.winner);
  assert.equal(league.code.find(r => r.wins).id, match.winner);
  assert.equal(league.code.length, 5);
  for (let i = 0; i < 2; i++) {
    const fixed = await post({ seed: match.seed });
    assert.equal(fixed.status, 200);
    assert.deepEqual(await fixed.json(), { ...match, ranked: false });
  }
  assert.deepEqual(await get('/api/ladder/code'), rows);
  assert.deepEqual((await get('/api/league')).code, league.code);
  assert.deepEqual(await get('/api/ladder/royale'), []);
  assert.deepEqual(await get('/api/ladder'), []);
  await server.league.reset();
  assert.deepEqual(await get('/api/ladder/code'), []);
});
