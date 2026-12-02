import { createEngine, bindDirections } from '../../core/engine.js';
import { initialState, reducer, validate } from './reducer.js';

const engine = createEngine({ initialState, reducer, validate });

const $ = selector => document.querySelector(selector);

$('#stoke').addEventListener('click', () => engine.dispatch('STOKE', { amount: 1 }));
$('#burn').addEventListener('click', () => engine.dispatch('BURN', {}));
$('#undo').addEventListener('click', () => engine.undo());
$('#redo').addEventListener('click', () => engine.redo());
$('#reset').addEventListener('click', () => engine.reset());

// Arrow-key adapter: Up stokes, Down burns. It ignores typing fields automatically.
const unbind = bindDirections(document.body, direction => {
  if (direction === 'up') engine.dispatch('STOKE', { amount: 1 });
  if (direction === 'down') engine.dispatch('BURN', {});
});

// One subscription renders everything. The unsubscribe handles are kept so a
// teardown path exists if this view is ever unmounted.
const unsubscribe = engine.subscribe((state, count) => {
  $('#flame').textContent = state.flame;
  $('#counts').textContent = `${count} events · redo ${engine.canRedo() ? 'available' : 'empty'}`;
  $('#undo').disabled = count === 0;
  $('#redo').disabled = !engine.canRedo();
  $('#log').innerHTML = state.log.map(line => `<li>${line}</li>`).join('');
});

// Exported for hosts that mount/unmount this starter inside a larger shell.
export function teardown() { unsubscribe(); unbind(); }
