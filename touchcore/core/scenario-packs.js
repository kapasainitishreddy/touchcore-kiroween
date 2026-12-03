import {createEngine} from './engine.js';
import {sameValue} from './state-equality.js';

/** Portable, versioned scenario-pack contract. Packs are data, never code. */
export const SCENARIO_PACK_FORMAT = 'touchcore-scenario-pack';
export const SCENARIO_PACK_VERSION = 1;
export const MAX_PACK_BYTES = 65536;
export const MAX_PACK_CASES = 8;
export const MAX_CASE_ACTIONS = 25;
/** Expectation the deliberate-mismatch demo substitutes; exported demo files keep it. */
export const DELIBERATE_MISMATCH_STATE = Object.freeze({__midnightDrill: 'deliberate expectation mismatch'});
export const MAX_DIFF_ENTRIES = 40;
export const MAX_DIFF_DEPTH = 12;
export const MAX_DIFF_NODES = 4000;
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
    expected[target] = {step: target, state: structuredClone(DELIBERATE_MISMATCH_STATE)};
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

const hasOwnKey = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isPlainContainer = value => {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
const kindOfValue = value => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);
const childPath = (path, key) => (/^[A-Za-z_$][\w$]*$/.test(key) ? path + '.' + key : path + '[' + JSON.stringify(key) + ']');

/**
 * Stable, bounded field-level differences between an expected and an actual
 * state. Object keys are visited in sorted order and arrays by index, so the
 * same inputs always give the same list. Missing fields are reported with
 * `expectedPresent`/`actualPresent` rather than as undefined values. Inputs
 * are never mutated; leaves are compared with the shared `sameValue`.
 */
export function diffStates(expected, actual, {maxEntries = MAX_DIFF_ENTRIES, maxDepth = MAX_DIFF_DEPTH, maxNodes = MAX_DIFF_NODES} = {}) {
  const diffs = [];
  let truncated = false;
  let nodes = 0;
  const record = (path, kind, expectedPresent, expectedValue, actualPresent, actualValue, extra = {}) => {
    if (diffs.length >= maxEntries) { truncated = true; return; }
    const entry = {path, kind, expectedPresent, actualPresent, ...extra};
    if (expectedPresent) entry.expected = structuredClone(expectedValue);
    if (actualPresent) entry.actual = structuredClone(actualValue);
    diffs.push(entry);
  };
  const walk = (path, e, a, ePresent, aPresent, depth) => {
    if (truncated) return;
    if (++nodes > maxNodes) { truncated = true; return; }
    if (!ePresent || !aPresent) {
      record(path, ePresent ? 'missing' : 'unexpected', ePresent, e, aPresent, a);
      return;
    }
    if (sameValue(e, a)) return;
    if (isPlainContainer(e) && isPlainContainer(a) && Array.isArray(e) === Array.isArray(a)) {
      if (depth >= maxDepth) { record(path, 'changed', true, e, true, a, {depthLimited: true}); return; }
      if (Array.isArray(e)) {
        const length = Math.max(e.length, a.length);
        for (let index = 0; index < length && !truncated; index++) {
          walk(path + '[' + index + ']', e[index], a[index], index < e.length, index < a.length, depth + 1);
        }
      } else {
        const keys = [...new Set([...Object.keys(e), ...Object.keys(a)])].sort();
        for (const key of keys) {
          if (truncated) break;
          walk(childPath(path, key), e[key], a[key], hasOwnKey(e, key), hasOwnKey(a, key), depth + 1);
        }
      }
      return;
    }
    record(path, kindOfValue(e) === kindOfValue(a) ? 'changed' : 'type', true, e, true, a);
  };
  walk('state', expected, actual, expected !== undefined, actual !== undefined, 0);
  return {diffs, truncated};
}

/** Readable one-cell rendering that keeps missing, empty and null distinct. */
export function formatDiffValue(present, value, maxLength = 120) {
  if (!present) return '(missing)';
  if (value === '') return '"" (empty string)';
  if (Array.isArray(value) && value.length === 0) return '[] (empty list)';
  if (isPlainContainer(value) && !Array.isArray(value) && Object.keys(value).length === 0) return '{} (empty object)';
  let text;
  try { text = JSON.stringify(value); } catch { text = String(value); }
  if (text === undefined) text = String(value);
  return text.length > maxLength ? text.slice(0, maxLength - 1) + '…' : text;
}

const REGRESSION_SUFFIX = /(?:-demo)?-regression-step-\d+$/;
const REGRESSION_TITLE = /^(?:Regression|Demonstration) · (.+) · step \d+$/;

/**
 * Turn a mismatch into an actionable regression report: the first divergent
 * action, stable field differences, and the smallest runnable failing pack
 * (the original prefix through the mismatch step, with every expectation copied
 * unchanged). The minimal pack is validated and re-run in a fresh isolated
 * engine; a report that does not reproduce the same step and differences is
 * rejected rather than exported.
 */
const scalarType = value => value === null ? 'null'
  : typeof value === 'string' ? 'string'
    : typeof value === 'boolean' ? 'boolean'
      : typeof value === 'number' && Number.isFinite(value) ? 'number' : null;

/** Parse the path syntax emitted by diffStates without evaluating it. */
function parseStatePath(path) {
  if (typeof path !== 'string' || !path.startsWith('state')) return null;
  if (path === 'state') return [];
  const segments = [];
  let index = 5;
  while (index < path.length) {
    if (path[index] === '.') {
      const match = /^\.([A-Za-z_$][\w$]*)/.exec(path.slice(index));
      if (!match) return null;
      segments.push(match[1]);
      index += match[0].length;
    } else if (path[index] === '[') {
      const rest = path.slice(index);
      const quoted = /^\[("(?:\\.|[^"\\])*")\]/.exec(rest);
      const indexed = /^\[(0|[1-9]\d*)\]/.exec(rest);
      if (quoted) {
        try { segments.push(JSON.parse(quoted[1])); } catch { return null; }
        index += quoted[0].length;
      } else if (indexed) {
        segments.push(Number(indexed[1]));
        index += indexed[0].length;
      } else return null;
    } else return null;
  }
  return segments;
}

/**
 * Find the first scalar field difference at the first mismatch. Object and
 * array differences are skipped: the compact editor handles one string,
 * finite number, boolean or null at a time. The returned segment list is
 * derived from the diff's own path, so nested fields stay editable without
 * evaluating a path or mutating the report.
 */
export function firstScalarEditTarget(result) {
  if (!result || result.status !== 'mismatch' || !result.firstMismatch) return null;
  const {diffs} = diffStates(result.firstMismatch.expected, result.firstMismatch.actual);
  for (const diff of diffs) {
    if (!diff.expectedPresent || !diff.actualPresent) continue;
    const valueType = scalarType(diff.expected);
    const actualType = scalarType(diff.actual);
    if (!valueType || !actualType) continue;
    const segments = parseStatePath(diff.path);
    if (!segments) continue;
    return {
      step: result.firstMismatch.step,
      path: diff.path,
      segments,
      valueType,
      actualType,
      expected: structuredClone(diff.expected),
      actual: structuredClone(diff.actual)
    };
  }
  return null;
}

/** Native-input text for a scalar. Strings stay unquoted and editable. */
export function scalarInputValue(value) {
  const type = scalarType(value);
  if (!type) return '';
  return type === 'string' ? value : String(value);
}

/**
 * Parse a typed native-input value without changing its expected JSON type.
 * In particular, malformed and non-finite numbers stay inline errors rather
 * than being silently coerced to 0, null or a different field type.
 */
export function parseScalarInput(text, type) {
  if (typeof text !== 'string') return fail('Type a value first.');
  if (type === 'string') return {ok: true, value: text};
  if (type === 'number') {
    const source = text.trim();
    if (!source || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(source)) {
      return fail('Enter a valid number, for example 3 or 0.5.');
    }
    const value = Number(source);
    if (!Number.isFinite(value)) return fail('Enter a finite number.');
    return {ok: true, value};
  }
  if (type === 'boolean') {
    if (text === 'true') return {ok: true, value: true};
    if (text === 'false') return {ok: true, value: false};
    return fail('Enter true or false.');
  }
  if (type === 'null') {
    if (text.trim() === 'null') return {ok: true, value: null};
    return fail('This field expects null.');
  }
  return fail('This scalar type cannot be edited inline.');
}

const valueAtPath = (root, segments) => {
  let value = root;
  for (const segment of segments) {
    if (value === null || typeof value !== 'object' || !hasOwnKey(value, segment)) return {ok: false};
    value = value[segment];
  }
  return {ok: true, value};
};

/**
 * Build an edited copy of a validated pack. The caller's pack, the failing
 * prefix and all non-target expectations are preserved; exactly one scalar
 * expected value changes in the clone. The clone is validated again before
 * it can be run or downloaded.
 */
export function buildEditedScenarioPack({pack, result, adapter, path, value} = {}) {
  const checked = validateScenarioPack(pack);
  if (!checked.ok) return fail('The source pack is invalid: ' + checked.error);
  if (!result || result.status !== 'mismatch' || !result.firstMismatch) return fail('Only a mismatched run can be edited.');
  if (!adapter || adapter.id !== result.app) return fail('This edit belongs to a different app.');
  const target = firstScalarEditTarget(result);
  if (!target) return fail('The first mismatch has no editable scalar field.');
  if (path !== undefined && path !== target.path) return fail('This edit is stale: the first scalar mismatch changed. Start a new edit.');
  if (scalarType(value) !== target.valueType) {
    return fail('This field expects ' + (target.valueType === 'null' ? 'null' : 'a ' + target.valueType) + '.');
  }
  const selected = selectScenarioCase(checked.pack, adapter.id);
  if (!selected.ok) return fail(selected.error);
  const scenario = selected.scenario;
  if (scenario.id !== result.caseId) return fail('This edit is stale: it belongs to a different case.');
  const step = result.firstMismatch.step;
  if (!Number.isInteger(step) || step < 0 || step >= scenario.expected.length) return fail('The mismatch step is outside this pack.');
  if (!sameValue(result.firstMismatch.expected, scenario.expected[step].state)) {
    return fail('This result is stale: its expectations do not match the source pack.');
  }
  const original = valueAtPath(scenario.expected[step].state, target.segments);
  if (!original.ok || !sameValue(original.value, target.expected)) {
    return fail('The expected field is no longer available. Start a new edit.');
  }
  const edited = structuredClone(checked.pack);
  const editedScenario = edited.cases.find(candidate => candidate.app === adapter.id && candidate.id === scenario.id);
  if (target.segments.length === 0) {
    editedScenario.expected[step].state = structuredClone(value);
  } else {
    const parentPath = target.segments.slice(0, -1);
    const parent = valueAtPath(editedScenario.expected[step].state, parentPath);
    const key = target.segments.at(-1);
    if (!parent.ok || parent.value === null || typeof parent.value !== 'object' || !hasOwnKey(parent.value, key)) {
      return fail('The expected field is no longer available. Start a new edit.');
    }
    parent.value[key] = structuredClone(value);
  }
  const validated = validateScenarioPack(edited);
  if (!validated.ok) return fail('The edited pack is invalid: ' + validated.error);
  return {
    ok: true,
    pack: validated.pack,
    json: JSON.stringify(validated.pack, null, 2),
    target,
    value: structuredClone(value)
  };
}

/**
 * Run an explicit edited clone through the real validator and a fresh
 * isolated app reducer. The source pack and live engine are never passed to
 * the reducer, so both the original run and live play stay untouched.
 */
export function runEditedScenario(options) {
  const edited = buildEditedScenarioPack(options);
  if (!edited.ok) return {...edited, status: 'error'};
  return {...edited, result: runScenarioCase(edited.pack, options.adapter)};
}

export function buildRegressionReport({pack, result, adapter, demonstration = false} = {}) {
  const checked = validateScenarioPack(pack);
  if (!checked.ok) return fail('Report source pack is invalid: ' + checked.error);
  if (!result || result.status !== 'mismatch' || !result.firstMismatch) return fail('Only a mismatched run has a regression report.');
  if (!adapter || adapter.id !== result.app) return fail('This report belongs to a different app.');
  const selected = selectScenarioCase(checked.pack, result.app);
  if (!selected.ok) return fail(selected.error);
  const scenario = selected.scenario;
  const step = result.firstMismatch.step;
  if (scenario.id !== result.caseId || !Number.isInteger(step) || step < 0 || step > scenario.actions.length) {
    return fail('This result is stale: it does not belong to the current pack.');
  }
  if (!Array.isArray(result.expected) || result.expected.length !== scenario.expected.length || !sameValue(result.expected[step].state, result.firstMismatch.expected)) {
    return fail('This result is stale: its expectations do not match the current pack.');
  }
  const failingExpectation = result.expected[step].state;
  const isDemo = Boolean(demonstration) || sameValue(failingExpectation, DELIBERATE_MISMATCH_STATE);
  if (!isDemo && !sameValue(failingExpectation, scenario.expected[step].state)) {
    return fail('This result is stale: its failing expectation is not in the current pack.');
  }
  const baseId = checked.pack.id.replace(REGRESSION_SUFFIX, '');
  const baseTitle = (REGRESSION_TITLE.exec(scenario.title) || [null, scenario.title])[1];
  const caseBaseId = scenario.id.replace(REGRESSION_SUFFIX, '');
  const tag = (isDemo ? '-demo' : '') + '-regression-step-' + step;
  const action = step === 0 ? null : structuredClone(scenario.actions[step - 1]);
  const minimal = {
    format: SCENARIO_PACK_FORMAT,
    version: SCENARIO_PACK_VERSION,
    id: baseId + tag,
    title: (isDemo ? 'Demonstration · ' : 'Regression · ') + baseTitle + ' · step ' + step,
    description: isDemo
      ? 'Demonstration only: produced by the deliberate mismatch demo, which replaced the step ' + step + ' expectation on purpose. The built-in pack itself passes.'
      : 'Smallest failing prefix of ' + caseBaseId + ' through step ' + step + '. Expectations are copied unchanged from the source file; nothing was rebased.',
    cases: [{
      app: scenario.app,
      id: caseBaseId + tag,
      title: (isDemo ? 'Demonstration · ' : 'Regression · ') + baseTitle + ' · step ' + step,
      backstory: scenario.backstory || '',
      actions: structuredClone(scenario.actions.slice(0, step)),
      expected: result.expected.slice(0, step + 1).map(entry => ({step: entry.step, state: structuredClone(entry.state)}))
    }]
  };
  const minimalChecked = validateScenarioPack(minimal);
  if (!minimalChecked.ok) return fail('Failing scenario could not be packaged: ' + minimalChecked.error);
  const diff = diffStates(result.firstMismatch.expected, result.firstMismatch.actual);
  const replay = runScenarioCase(minimalChecked.pack, adapter);
  const replayDiff = replay.status === 'mismatch' ? diffStates(replay.firstMismatch.expected, replay.firstMismatch.actual) : null;
  if (replay.status !== 'mismatch' || replay.firstMismatch.step !== step || !sameValue(replayDiff, diff)) {
    return fail('The failing scenario did not reproduce the same mismatch, so it was not exported.');
  }
  return {
    ok: true,
    report: {
      app: scenario.app,
      caseId: scenario.id,
      step,
      actionIndex: step === 0 ? null : step,
      action,
      demonstration: isDemo,
      diffs: diff.diffs,
      truncated: diff.truncated,
      pack: minimalChecked.pack,
      json: JSON.stringify(minimalChecked.pack, null, 2),
      filename: 'touchcore-' + scenario.app + (isDemo ? '-regression-demo-step-' : '-regression-step-') + step + '.json'
    }
  };
}
