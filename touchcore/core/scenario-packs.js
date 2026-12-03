import {createEngine} from './engine.js';
import {sameValue} from './state-equality.js';

/** Portable, versioned scenario-pack contract. Packs are data, never code. */
export const SCENARIO_PACK_FORMAT = 'touchcore-scenario-pack';
export const SCENARIO_PACK_VERSION = 1;
export const MAX_PACK_BYTES = 65536;
export const MAX_PACK_CASES = 8;
export const MAX_CASE_ACTIONS = 25;
const MAX_JSON_DEPTH = 24;
const MAX_JSON_NODES = 20000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const fail = error => ({ok: false, error});
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const byteLength = text => (typeof TextEncoder === 'undefined' ? text.length : new TextEncoder().encode(text).length);

function checkJson(value, path = 'pack', depth = 0, budget = {nodes: 0}) {
  if (depth > MAX_JSON_DEPTH) return 'Pack nesting is too deep.';
  if (++budget.nodes > MAX_JSON_NODES) return 'Pack contains too much data.';
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? null : 'Pack contains a non-finite number.';
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const error = checkJson(value[index], path + '[' + index + ']', depth + 1, budget);
      if (error) return error;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) return 'Pack contains a forbidden key: ' + key + '.';
      const error = checkJson(value[key], path + '.' + key, depth + 1, budget);
      if (error) return error;
    }
    return null;
  }
  return 'Pack contains a non-JSON value.';
}

/** Validate and clone a scenario pack. The input is never mutated. */
export function validateScenarioPack(input) {
  const jsonError = checkJson(input);
  if (jsonError) return fail(jsonError);
  if (!isObject(input)) return fail('Pack must be a JSON object.');
  if (input.format !== SCENARIO_PACK_FORMAT) return fail('This is not a TouchCore scenario pack.');
  if (input.version !== SCENARIO_PACK_VERSION) return fail('Unsupported scenario pack version: ' + input.version + '.');
  if (typeof input.id !== 'string' || !input.id) return fail('Pack is missing an id.');
  if (typeof input.title !== 'string' || !input.title) return fail('Pack is missing a title.');
  if (!Array.isArray(input.cases) || input.cases.length < 1 || input.cases.length > MAX_PACK_CASES) {
    return fail('Pack must contain between 1 and ' + MAX_PACK_CASES + ' cases.');
  }
  const caseIds = new Set();
  const appIds = new Set();
  for (let index = 0; index < input.cases.length; index++) {
    const scenario = input.cases[index];
    if (!isObject(scenario)) return fail('Case ' + index + ' must be an object.');
    for (const field of ['app', 'id', 'title']) {
      if (typeof scenario[field] !== 'string' || !scenario[field]) return fail('Case ' + index + ' is missing ' + field + '.');
    }
    if (scenario.backstory !== undefined && typeof scenario.backstory !== 'string') return fail('Case ' + scenario.id + ' has an invalid backstory.');
    if (caseIds.has(scenario.id)) return fail('Duplicate case id: ' + scenario.id + '.');
    if (appIds.has(scenario.app)) return fail('Only one case per app is allowed; duplicate app: ' + scenario.app + '.');
    caseIds.add(scenario.id);
    appIds.add(scenario.app);
    if (!Array.isArray(scenario.actions) || scenario.actions.length > MAX_CASE_ACTIONS) {
      return fail('Case ' + scenario.id + ' must contain at most ' + MAX_CASE_ACTIONS + ' actions.');
    }
    for (let actionIndex = 0; actionIndex < scenario.actions.length; actionIndex++) {
      const action = scenario.actions[actionIndex];
      if (!isObject(action) || typeof action.type !== 'string' || !action.type || !isObject(action.payload)) {
        return fail('Case ' + scenario.id + ' action ' + (actionIndex + 1) + ' must have a type and object payload.');
      }
    }
    if (!Array.isArray(scenario.expected) || scenario.expected.length !== scenario.actions.length + 1) {
      return fail('Case ' + scenario.id + ' must include expected state for every step, including step 0.');
    }
    for (let step = 0; step < scenario.expected.length; step++) {
      const entry = scenario.expected[step];
      if (!isObject(entry) || entry.step !== step || !('state' in entry)) {
        return fail('Case ' + scenario.id + ' expected entry ' + step + ' is invalid.');
      }
    }
  }
  let serialized;
  try { serialized = JSON.stringify(input); } catch { return fail('Pack is not JSON-serializable.'); }
  if (byteLength(serialized) > MAX_PACK_BYTES) return fail('Pack exceeds the ' + Math.round(MAX_PACK_BYTES / 1024) + ' KB limit.');
  return {ok: true, pack: structuredClone(input)};
}

/**
 * Build a one-case scenario pack from the exact displayed replay prefix.
 * The expected timeline includes step 0 and every recorded state through the
 * selected step. Returns a validated pack or a useful rejection; callers must
 * not download on failure.
 */
export function buildScenarioBlueprint({adapter, trace, index, id, title, description = '', backstory = ''}) {
  if (!adapter || typeof adapter.id !== 'string' || !adapter.id) return fail('Scenario blueprints are unavailable for this app.');
  if (!Array.isArray(trace) || trace.length === 0) return fail('No replay is available to blueprint.');
  if (!Number.isInteger(index) || index < 0 || index >= trace.length) return fail('Choose a replay step to blueprint.');
  if (typeof id !== 'string' || !id || typeof title !== 'string' || !title) return fail('Blueprint identity is missing.');
  const actions = [];
  for (let step = 1; step <= index; step++) {
    const event = trace[step] && trace[step].event;
    if (!event || typeof event.type !== 'string' || !event.payload || typeof event.payload !== 'object') {
      return fail('The selected replay prefix is missing an action at step ' + step + '.');
    }
    actions.push({type: event.type, payload: structuredClone(event.payload)});
  }
  if (actions.length < 1) return fail('Select a step with at least one recorded action (1–25 events).');
  if (actions.length > MAX_CASE_ACTIONS) {
    return fail('This blueprint has ' + actions.length + ' events; choose a step with at most ' + MAX_CASE_ACTIONS + '.');
  }
  const expected = [];
  for (let step = 0; step <= index; step++) {
    if (!trace[step] || !('state' in trace[step])) return fail('The selected replay prefix is missing state at step ' + step + '.');
    expected.push({step, state: structuredClone(trace[step].state)});
  }
  const pack = {
    format: SCENARIO_PACK_FORMAT,
    version: SCENARIO_PACK_VERSION,
    id,
    title,
    description,
    cases: [{
      app: adapter.id,
      id: id + '-' + adapter.id,
      title,
      backstory,
      actions,
      expected
    }]
  };
  const checked = validateScenarioPack(pack);
  if (!checked.ok) return fail(checked.error);
  return {ok: true, pack: checked.pack, json: JSON.stringify(checked.pack, null, 2)};
}

/** Parse and validate JSON text with an explicit byte bound. */
export function parseScenarioPack(text) {
  if (typeof text !== 'string') return fail('Pack must be JSON text.');
  if (byteLength(text) > MAX_PACK_BYTES) return fail('Pack exceeds the ' + Math.round(MAX_PACK_BYTES / 1024) + ' KB limit.');
  let parsed;
  try { parsed = JSON.parse(text); } catch (error) { return fail('Pack is not valid JSON: ' + error.message); }
  return validateScenarioPack(parsed);
}

/** Select the one case for this app; missing/wrong-app packs are errors. */
export function selectScenarioCase(pack, appId) {
  if (!pack || !Array.isArray(pack.cases)) return fail('Pack is not validated.');
  const matches = pack.cases.filter(scenario => scenario.app === appId);
  if (!matches.length) return fail('This pack has no case for ' + appId + '.');
  if (matches.length > 1) return fail('This pack has more than one case for ' + appId + '.');
  return {ok: true, scenario: matches[0]};
}

/** Find the first actual/expected state mismatch by timeline step. */
export function firstStateMismatch(actualTrace, expectedTrace) {
  const length = Math.max(actualTrace.length, expectedTrace.length);
  for (let step = 0; step < length; step++) {
    const actual = actualTrace[step];
    const expected = expectedTrace[step];
    if (!actual || !expected) {
      return {
        step,
        kind: 'missing',
        expected: expected ? expected.state : null,
        actual: actual ? actual.state : null,
        message: 'Step ' + step + ': ' + (!actual ? 'actual' : 'expected') + ' state is missing.'
      };
    }
    if (!sameValue(actual.state, expected.state)) {
      return {
        step,
        kind: 'state',
        expected: expected.state,
        actual: actual.state,
        message: 'Step ' + step + ': expected state does not match actual state.'
      };
    }
  }
  return null;
}

/**
 * Run one case in an isolated engine built from the app's real initial state,
 * reducer and validator. The caller's live engine is never passed in.
 */
export function runScenarioCase(pack, adapter, {deliberateMismatch = false} = {}) {
  const checked = validateScenarioPack(pack);
  if (!checked.ok) return {status: 'error', stage: 'pack', error: checked.error};
  if (!adapter || typeof adapter.id !== 'string' || !('initialState' in adapter) || typeof adapter.reducer !== 'function') {
    return {status: 'error', stage: 'app', error: 'This app cannot run scenario packs.'};
  }
  const selected = selectScenarioCase(checked.pack, adapter.id);
  if (!selected.ok) return {status: 'error', stage: 'app', error: selected.error};
  const scenario = selected.scenario;
  let engine;
  try {
    engine = createEngine({
      initialState: adapter.initialState,
      reducer: adapter.reducer,
      validate: typeof adapter.validate === 'function' ? adapter.validate : () => true,
      maxEvents: MAX_CASE_ACTIONS
    });
  } catch (error) {
    return {status: 'error', stage: 'engine', error: error.message};
  }
  const trace = [{step: 0, state: engine.getState()}];
  for (let index = 0; index < scenario.actions.length; index++) {
    const action = scenario.actions[index];
    let accepted;
    try { accepted = engine.dispatch(action.type, action.payload); } catch (error) {
      return {status: 'error', stage: 'action', step: index + 1, error: 'Action ' + (index + 1) + ' (' + action.type + ') failed: ' + error.message, trace};
    }
    if (!accepted) {
      return {status: 'error', stage: 'action', step: index + 1, error: 'Action ' + (index + 1) + ' (' + action.type + ') was rejected by app validation.', trace};
    }
    trace.push({step: index + 1, state: engine.getState()});
  }
  const expected = scenario.expected.map(entry => ({step: entry.step, state: structuredClone(entry.state)}));
  let demonstration = null;
  if (deliberateMismatch) {
    const target = Math.min(1, expected.length - 1);
    demonstration = {step: target, original: structuredClone(expected[target].state)};
    expected[target] = {step: target, state: {__midnightDrill: 'deliberate expectation mismatch'}};
  }
  const mismatch = firstStateMismatch(trace, expected);
  const base = {
    app: adapter.id,
    caseId: scenario.id,
    title: scenario.title,
    backstory: scenario.backstory || '',
    steps: scenario.actions.length,
    trace,
    expected,
    demonstration
  };
  if (mismatch) {
    return {
      ...base,
      status: 'mismatch',
      firstMismatch: mismatch,
      message: 'First mismatch at step ' + mismatch.step + '. Expected state does not match actual state.'
    };
  }
  return {
    ...base,
    status: 'success',
    firstMismatch: null,
    message: 'All ' + scenario.actions.length + ' actions matched the expected states.'
  };
}