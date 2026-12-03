/**
 * Versioned replay envelopes with bounded, pure migrations.
 *
 * The engine keeps its own touchcore-events-v1 record. This module wraps that
 * record in an explicit format/version envelope, migrates legacy raw event
 * logs, previews compatibility in an isolated fork, and only then applies the
 * replay to the live engine. No function here evaluates imported data.
 */
export const REPLAY_FORMAT = 'touchcore-replay';
export const REPLAY_VERSION = 2;
export const LEGACY_ENGINE_SCHEMA = 'touchcore-events-v1';
export const MAX_MIGRATION_STEPS = 8;

const clone = value => structuredClone(value);

export function replayAppFor(key) {
  const value = String(key || '');
  if (value.includes('hero')) return 'hero-trials';
  if (value.includes('science')) return 'science-playground';
  return 'unknown';
}

export function replayAppLabel(app) {
  return app === 'hero-trials' ? 'Hero Trials' : app === 'science-playground' ? 'Science Playground' : app;
}

/** Wrap the engine's real export in the current versioned envelope. */
export function createReplay(engine, {app = 'unknown'} = {}) {
  if (!engine || typeof engine.export !== 'function') throw new TypeError('An engine is required to export a replay.');
  return {format: REPLAY_FORMAT, version: REPLAY_VERSION, app: String(app || 'unknown'), payload: engine.export()};
}

/**
 * Export a saved branch record without touching the live engine. The record is
 * imported into an isolated fork, then wrapped in the same versioned envelope
 * used by live exports.
 */
export function createReplayFromRecord(engine, record, {app = 'unknown'} = {}) {
  if (!engine || typeof engine.fork !== 'function') throw new TypeError('An engine is required to export a saved branch.');
  const scratch = engine.fork();
  scratch.import(record);
  return createReplay(scratch, {app});
}

const MIGRATIONS = {
  0: {
    to: 1,
    migrate(record) {
      if (record && record.format === REPLAY_FORMAT && record.version === 0) {
        return {format: REPLAY_FORMAT, version: 1, payload: clone(record.payload)};
      }
      return {format: REPLAY_FORMAT, version: 1, payload: clone(record)};
    }
  },
  1: {
    to: 2,
    migrate(record, {app}) {
      return {...clone(record), version: 2, app: String(record.app || app || 'unknown')};
    }
  }
};

/**
 * Build a bounded migrator. Migrations are pure: they receive clones and the
 * input is never mutated. Exported so the bound can be tested directly.
 */
export function createReplayMigrator(migrations, {maxSteps = MAX_MIGRATION_STEPS} = {}) {
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 100) throw new RangeError('Invalid migration step limit.');
  return function migrate(input, {app = 'unknown'} = {}) {
    let record;
    let version;
    if (input && input.format === REPLAY_FORMAT) {
      if (!Number.isInteger(input.version) || input.version < 0) return {status: 'error', error: 'Replay version must be a non-negative integer.'};
      version = input.version;
      record = clone(input);
    } else if (input && input.schema === LEGACY_ENGINE_SCHEMA) {
      version = 0;
      record = clone(input);
    } else {
      return {status: 'error', error: 'This is not a TouchCore replay. Expected a versioned replay or a legacy event log.'};
    }
    if (version > REPLAY_VERSION) {
      return {status: 'error', error: 'This replay uses version ' + version + '; this app supports up to version ' + REPLAY_VERSION + '.'};
    }
    const fromVersion = version;
    const applied = [];
    let steps = 0;
    while (version < REPLAY_VERSION) {
      if (steps >= maxSteps) return {status: 'error', error: 'Replay migration exceeded the ' + maxSteps + '-step limit.'};
      const migration = migrations[version];
      if (!migration) return {status: 'error', error: 'No migration is available from replay version ' + version + '.'};
      const from = version;
      const next = migration.migrate(clone(record), {app});
      if (!next || !Number.isInteger(migration.to) || migration.to <= from) {
        return {status: 'error', error: 'Migration from replay version ' + from + ' is invalid.'};
      }
      record = next;
      version = migration.to;
      applied.push({from, to: version});
      steps++;
    }
    if (version !== REPLAY_VERSION) return {status: 'error', error: 'Replay migration did not reach the supported version.'};
    return {status: 'ok', fromVersion, toVersion: version, record, migrations: applied};
  };
}

export const migrateReplay = createReplayMigrator(MIGRATIONS);

function friendlyReplayError(error) {
  const message = error && error.message ? error.message : String(error);
  if (message === 'This replay is not compatible with this application.') return 'This replay\'s initial state or event limit is not compatible with this app.';
  if (message === 'Invalid replay event.') return 'This replay contains an event the app does not accept.';
  if (message === 'Reducer must return state.') return 'This replay does not match the app\'s reducer.';
  return message;
}

/**
 * Preview a replay without touching the live engine. Compatibility is checked
 * by replaying the migrated record in an isolated fork.
 */
export function previewReplay(input, engine, {app = 'unknown'} = {}) {
  const migrated = migrateReplay(input, {app});
  if (migrated.status === 'error') return {status: 'error', stage: 'migration', error: migrated.error, fromVersion: migrated.fromVersion ?? null};
  const record = migrated.record;
  const base = {fromVersion: migrated.fromVersion, toVersion: migrated.toVersion, migrations: migrated.migrations};
  if (!record || record.format !== REPLAY_FORMAT || record.version !== REPLAY_VERSION || !record.payload || typeof record.payload !== 'object') {
    return {...base, status: 'error', stage: 'envelope', error: 'Replay envelope is incomplete or uses an unsupported format.'};
  }
  if (app && record.app !== app) {
    return {...base, status: 'error', stage: 'app', app: record.app, error: 'This replay is for ' + replayAppLabel(record.app) + ', not ' + replayAppLabel(app) + '.'};
  }
  if (!engine || typeof engine.fork !== 'function') return {...base, status: 'error', stage: 'engine', error: 'An engine is required to preview this replay.'};
  try {
    const scratch = engine.fork();
    scratch.import(record.payload);
    return {
      ...base,
      status: 'compatible',
      stage: 'preview',
      app: record.app,
      eventCount: record.payload.events.length,
      state: scratch.getState(),
      record
    };
  } catch (error) {
    return {
      ...base,
      status: 'error',
      stage: 'replay',
      app: record.app,
      eventCount: Array.isArray(record.payload.events) ? record.payload.events.length : 0,
      error: friendlyReplayError(error)
    };
  }
}

/**
 * Preview first, then apply. Errors leave the live engine untouched; success
 * uses engine.import, which is itself atomic.
 */
export function applyReplay(input, engine, {app = 'unknown'} = {}) {
  const preview = previewReplay(input, engine, {app});
  if (preview.status !== 'compatible') return {...preview, status: 'error'};
  try {
    engine.import(preview.record.payload);
    return {...preview, status: 'applied', state: engine.getState()};
  } catch (error) {
    return {
      status: 'error',
      stage: 'apply',
      error: friendlyReplayError(error),
      fromVersion: preview.fromVersion,
      toVersion: preview.toVersion,
      migrations: preview.migrations,
      app: preview.app,
      eventCount: preview.eventCount
    };
  }
}