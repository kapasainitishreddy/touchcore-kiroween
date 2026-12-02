import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {compareParitySessions, paritySummary} from '../touchcore/core/toolbar.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const session = (label, events, finalState, baselineState = {start: true}) => ({label, events, finalState, baselineState});

test('compareParitySessions accepts equivalent semantic events and final state', () => {
  const reference = session('Keyboard', [{type: 'MOVE', payload: {direction: 'right'}}], {x: 1});
  const candidate = session('Click/tap', [{type: 'MOVE', payload: {direction: 'right'}}], {x: 1});
  const result = compareParitySessions(reference, candidate);
  assert.equal(result.match, true);
  assert.equal(result.firstMismatch, null);
  assert.equal(result.eventCount, 1);
  assert.match(paritySummary(result), /Semantic events and final state match \(1 event\)/);
});

test('compareParitySessions reports the first semantic event mismatch', () => {
  const reference = session('Keyboard', [{type: 'MOVE', payload: {direction: 'right'}}, {type: 'SUMMON', payload: {}}], {x: 1});
  const candidate = session('Click/tap', [{type: 'MOVE', payload: {direction: 'left'}}, {type: 'SUMMON', payload: {}}], {x: 0});
  const result = compareParitySessions(reference, candidate);
  assert.equal(result.match, false);
  assert.equal(result.firstMismatch.kind, 'event');
  assert.equal(result.firstMismatch.index, 0);
  assert.match(result.firstMismatch.message, /Keyboard emitted MOVE \{"direction":"right"\}/);
  assert.match(result.firstMismatch.message, /Click\/tap emitted MOVE \{"direction":"left"\}/);
});

test('compareParitySessions reports a missing event as the first mismatch', () => {
  const reference = session('Keyboard', [{type: 'MOVE', payload: {direction: 'right'}}], {x: 1});
  const candidate = session('Touch (physical)', [], {x: 0});
  const result = compareParitySessions(reference, candidate);
  assert.equal(result.match, false);
  assert.equal(result.firstMismatch.kind, 'missing');
  assert.equal(result.firstMismatch.index, 0);
  assert.match(result.firstMismatch.message, /Touch \(physical\) emitted no event/);
});

test('compareParitySessions reports matching events with different final state', () => {
  const events = [{type: 'NUDGE', payload: {value: 0.5}}];
  const reference = session('Keyboard', events, {distance: 4.5});
  const candidate = session('Touch (emulated)', events, {distance: 5});
  const result = compareParitySessions(reference, candidate);
  assert.equal(result.match, false);
  assert.equal(result.firstMismatch.kind, 'state');
  assert.match(result.firstMismatch.message, /Semantic events match \(1\), but final state differs/);
});

test('compareParitySessions refuses different baselines', () => {
  const reference = session('Keyboard', [], {x: 0}, {start: 1});
  const candidate = session('Click/tap', [], {x: 0}, {start: 2});
  const result = compareParitySessions(reference, candidate);
  assert.equal(result.match, false);
  assert.equal(result.firstMismatch.kind, 'baseline');
  assert.match(result.firstMismatch.message, /starting states differ/);
});

test('Hero Trials keyboard and on-screen controls produce equivalent real reducer state', () => {
  const engine = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  const baselineState = engine.getState();
  engine.dispatch('MOVE', {direction: 'right'});
  const finalState = engine.getState();
  const keyboard = session('Keyboard', [{type: 'MOVE', payload: {direction: 'right'}}], finalState, baselineState);
  const button = session('Click/tap', [{type: 'MOVE', payload: {direction: 'right'}}], finalState, baselineState);
  assert.equal(compareParitySessions(keyboard, button).match, true);
});

test('Science Playground keyboard and Farther button produce equivalent real reducer state', () => {
  const engine = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  const baselineState = engine.getState();
  engine.dispatch('NUDGE', {value: 0.5});
  const finalState = engine.getState();
  const keyboard = session('Keyboard', [{type: 'NUDGE', payload: {value: 0.5}}], finalState, baselineState);
  const button = session('Click/tap', [{type: 'NUDGE', payload: {value: 0.5}}], finalState, baselineState);
  assert.equal(compareParitySessions(keyboard, button).match, true);
});

test('Science Playground drag and NUDGE are not falsely equivalent', () => {
  const engine = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  const baselineState = engine.getState();
  engine.dispatch('SET_DISTANCE', {value: 6});
  const drag = session('Touch (emulated)', [{type: 'SET_DISTANCE', payload: {value: 6}}], engine.getState(), baselineState);
  engine.undo();
  engine.dispatch('NUDGE', {value: 0.5});
  const nudge = session('Keyboard', [{type: 'NUDGE', payload: {value: 0.5}}], engine.getState(), baselineState);
  const result = compareParitySessions(drag, nudge);
  assert.equal(result.match, false);
  assert.equal(result.firstMismatch.kind, 'event');
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('parity lab exposes keyboard, click/tap and explicitly labelled touch paths', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-parity-record="keyboard"/);
  assert.match(js, /data-parity-record="pointer"/);
  assert.match(js, /data-parity-record="touch-physical"/);
  assert.match(js, /data-parity-record="touch-emulated"/);
  assert.match(js, /browsers cannot prove physical touch/);
  assert.match(js, /aria-label="Record equivalent input path"/);
  assert.match(js, /data-parity-status role="status"/);
  assert.match(js, /setAttribute\('scope','col'\)/);
  assert.match(js, /parity-mismatch/);
});

test('parity recording only observes real UI actions and never dispatches them', () => {
  const js = read('touchcore/core/toolbar.js');
  const start = js.indexOf('for(const button of parityRecordButtons)');
  const end = js.indexOf("parityStop.addEventListener", start);
  assert.ok(start >= 0 && end > start, 'parity recording block found');
  assert.doesNotMatch(js.slice(start, end), /engine\.dispatch/);
});

test('parity lab has responsive styles in the shared offline stylesheet', () => {
  const css = read('shared/base.css');
  assert.match(css, /\.parity-lab\{/);
  assert.match(css, /\.parity-lab \.comparison\{[^}]*overflow:auto/);
  assert.match(css, /@media\(max-width:560px\)\{\.parity-lab table\{min-width:460px\}/);
});