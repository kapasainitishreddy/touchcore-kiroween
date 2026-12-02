/** TouchCore 0.2: pure semantic state, isolated forks and transactional replay. */
export function createEngine({ initialState, reducer, validate = () => true, maxEvents = 500 }) {
  if (typeof reducer !== 'function') throw new TypeError('A reducer is required.');
  if (!Number.isInteger(maxEvents) || maxEvents < 1 || maxEvents > 50000) throw new RangeError('Invalid event limit.');
  const baseline = structuredClone(initialState);
  let state = structuredClone(baseline);
  let events = [];
  let future = [];
  const subscribers = new Set();
  const notify = () => { for (const fn of subscribers) fn(structuredClone(state), events.length); };
  const step = (previous, event) => {
    if (!event || typeof event.type !== 'string' || !event.payload || typeof event.payload !== 'object' || !validate(event.type, event.payload)) throw new Error('Invalid replay event.');
    const next = reducer(structuredClone(previous), structuredClone(event));
    if (next === undefined) throw new Error('Reducer must return state.');
    return structuredClone(next);
  };
  const replay = history => history.reduce(step, structuredClone(baseline));
  const api = {
    getState: () => structuredClone(state),
    getEvents: () => structuredClone(events),
    canRedo: () => future.length > 0,
    dispatch(type, payload = {}) {
      if (typeof type !== 'string' || !payload || typeof payload !== 'object' || !validate(type, payload)) return false;
      if (events.length >= maxEvents) throw new Error('History full. Export or reset this session.');
      const event = { type, payload: structuredClone(payload) };
      const next = step(state, event);
      state = next;
      events.push(event);
      future = [];
      notify();
      return true;
    },
    undo() {
      if (!events.length) return false;
      const previous = events.slice(0, -1);
      const next = replay(previous);
      future.push(events[events.length - 1]);
      events = previous;
      state = next;
      notify();
      return true;
    },
    redo() {
      if (!future.length) return false;
      const event = future[future.length - 1];
      state = step(state, event);
      future.pop();
      events.push(event);
      notify();
      return true;
    },
    position: () => ({ step: events.length, total: events.length + future.length }),
    /** Move to step n of the full timeline (undone steps included). Nothing is lost: later steps stay available to redo. */
    seek(n) {
      const all = [...events, ...future.slice().reverse()];
      if (!Number.isInteger(n) || n < 0 || n > all.length) throw new RangeError('Step is outside the timeline.');
      if (n === events.length) return false;
      const target = all.slice(0, n);
      const next = replay(target); // verify before changing anything
      events = target; future = all.slice(n).reverse(); state = next;
      notify();
      return true;
    },
    reset() { events = []; future = []; state = structuredClone(baseline); notify(); },
    trace() {
      let cursor = structuredClone(baseline);
      return [{ step: 0, state: structuredClone(cursor) }, ...events.map((event, i) => {
        cursor = step(cursor, event);
        return { step: i + 1, event: structuredClone(event), state: structuredClone(cursor) };
      })];
    },
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
      subscribers.add(listener);
      listener(structuredClone(state), events.length);
      return () => subscribers.delete(listener);
    },
    export() { return { schema: 'touchcore-events-v1', initialState: structuredClone(baseline), events: structuredClone(events) }; },
    import(record) {
      if (!record || record.schema !== 'touchcore-events-v1' || !Array.isArray(record.events) || record.events.length > maxEvents || JSON.stringify(record.initialState) !== JSON.stringify(baseline)) throw new Error('This replay is not compatible with this application.');
      const candidate = structuredClone(record.events);
      const next = replay(candidate); // Validate the entire replay before changing any state.
      events = candidate; state = next; future = []; notify();
      return true;
    },
    fork() {
      const branch = createEngine({ initialState: baseline, reducer, validate, maxEvents });
      branch.import(api.export());
      return branch;
    }
  };
  return api;
}

/** Accessible keyboard and pointer adapter. Returns a complete teardown. */
export function bindDirections(node, onDirection, { keyboard = true, threshold = 32, swipe = true, onInput = () => {} } = {}) {
  const swipeOn = () => (typeof swipe === 'function' ? swipe() : swipe);
  const doc = node.ownerDocument;
  let activePointer = null;
  const directions = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  
  const key = event => {
    if (!keyboard || !directions[event.key] || event.target.closest('input,textarea,select,[contenteditable]')) return;
    event.preventDefault();
    onInput('keyboard ' + event.key);
    onDirection(directions[event.key]);
  };
  
  const down = event => {
    if (!swipeOn() || activePointer !== null) return;
    if (event.isPrimary === false || event.button !== 0) return;
    if (event.target.closest('button,input,textarea,select,a,[contenteditable]')) return;
    activePointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  
  const up = event => {
    if (!activePointer || activePointer.id !== event.pointerId) return;
    const start = activePointer;
    activePointer = null;
    if (event.isPrimary === false || event.button !== 0) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    activePointer = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    onInput('swipe');
    onDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  };
  
  const cancel = event => {
    if (activePointer && activePointer.id === event.pointerId) {
      activePointer = null;
    }
  };
  
  const interrupt = () => { activePointer = null; };
  const win = doc.defaultView;
  const hidden = () => { if (doc.hidden) interrupt(); };
  win?.addEventListener('blur', interrupt);
  doc.addEventListener('visibilitychange', hidden);
  doc.addEventListener('keydown', key);
  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  
  return () => {
    win?.removeEventListener('blur', interrupt);
    doc.removeEventListener('visibilitychange', hidden);
    doc.removeEventListener('keydown', key);
    node.removeEventListener('pointerdown', down);
    node.removeEventListener('pointerup', up);
    node.removeEventListener('pointercancel', cancel);
    activePointer = null;
  };
}
