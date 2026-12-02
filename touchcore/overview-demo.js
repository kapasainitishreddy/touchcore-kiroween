/**
 * TouchCore Overview Interactive Proof
 * Demonstrates one semantic engine driving a simple proof: a counter
 * Records, undoes, seeks through history, and replays all from the same events.
 */
import { createEngine, bindDirections } from './core/engine.js';
import { $ } from '../shared/common.js';

// Pure reducer: increment or decrement by 1
const counterReducer = (state, event) => {
  if (event.type === 'INCREMENT') return { count: state.count + 1 };
  if (event.type === 'DECREMENT') return { count: state.count - 1 };
  return state;
};

// Validator: only allow these two actions
const validate = (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type);

// Create engine with minimal state
const engine = createEngine({
  initialState: { count: 0 },
  reducer: counterReducer,
  validate,
  maxEvents: 50
});

export function attachOverviewDemo(hostSelector) {
  const host = $(hostSelector);
  if (!host) return;

  // Build HTML for the demo
  const demo = document.createElement('div');
  demo.className = 'overview-proof';
  demo.innerHTML = `
    <div class="proof-container">
      <div class="proof-display">
        <div class="proof-counter" role="status" aria-live="polite" aria-label="Counter value">0</div>
        <div class="proof-hint">Tap buttons or use ← → keys</div>
      </div>
      
      <div class="proof-controls">
        <button class="proof-btn proof-dec" aria-label="Decrement counter">←</button>
        <button class="proof-btn proof-inc" aria-label="Increment counter">→</button>
      </div>
      
      <div class="proof-history">
        <div class="proof-actions">
          <span class="proof-label">Actions:</span>
          <div class="proof-timeline" role="log" aria-label="Action history"></div>
        </div>
      </div>
      
      <div class="proof-seek">
        <label for="proof-scrub" class="proof-label">Scrub through history:</label>
        <input 
          type="range" 
          id="proof-scrub" 
          min="0" 
          max="0" 
          value="0" 
          step="1" 
          aria-label="Scrub through counter history"
          disabled
        >
        <output for="proof-scrub" class="proof-output">0 of 0</output>
      </div>
      
      <div class="proof-state">
        <span class="proof-label">State:</span>
        <code class="proof-json">{"count":0}</code>
      </div>
    </div>
  `;
  host.append(demo);

  // Wire up controls
  const display = demo.querySelector('.proof-counter');
  const timeline = demo.querySelector('.proof-timeline');
  const scrub = demo.querySelector('#proof-scrub');
  const scrubOut = demo.querySelector('.proof-output');
  const stateCode = demo.querySelector('.proof-json');
  const decBtn = demo.querySelector('.proof-dec');
  const incBtn = demo.querySelector('.proof-inc');

  // Update display when state changes
  const updateDisplay = () => {
    const state = engine.getState();
    const events = engine.getEvents();
    const pos = engine.position();
    
    display.textContent = state.count;
    stateCode.textContent = JSON.stringify(state);
    scrub.max = String(pos.total);
    scrub.value = String(pos.step);
    scrub.disabled = pos.total === 0;
    scrubOut.textContent = `${pos.step} of ${pos.total}`;
    
    // Update timeline with last 5 actions
    const recentEvents = events.slice(-5);
    timeline.innerHTML = recentEvents.length === 0 
      ? '<span class="proof-empty">(no actions yet)</span>'
      : recentEvents.map((e, i) => {
          const isActive = i === recentEvents.length - 1 && events.length === pos.step;
          return `<span class="proof-action ${isActive ? 'active' : ''}" title="Action ${events.length - recentEvents.length + i + 1}">${e.type === 'INCREMENT' ? '↑' : '↓'}</span>`;
        }).join('');
  };

  // Dispatch helper
  const dispatch = (type) => {
    if (engine.dispatch(type, {})) {
      updateDisplay();
    }
  };

  // Button handlers
  decBtn.addEventListener('click', () => dispatch('DECREMENT'));
  incBtn.addEventListener('click', () => dispatch('INCREMENT'));

  // Keyboard support (← and → arrows)
  bindDirections(demo, (direction) => {
    if (direction === 'left') dispatch('DECREMENT');
    if (direction === 'right') dispatch('INCREMENT');
  }, { swipe: false, onInput: () => {} });

  // Scrubber (seek through history)
  scrub.addEventListener('input', () => {
    try {
      engine.seek(Number(scrub.value));
      updateDisplay();
    } catch (e) {
      // Invalid seek, ignore
    }
  });

  // Subscribe to engine changes
  engine.subscribe(() => updateDisplay());

  // Initial render
  updateDisplay();

  return { engine, demo };
}
