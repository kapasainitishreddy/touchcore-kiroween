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

export function attachOverviewDemo(hostSelector) {
  const host = $(hostSelector);
  if (!host) return;

  // Create engine for this instance (not module-global)
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: counterReducer,
    validate,
    maxEvents: 50
  });

  // Build HTML for the demo
  const demo = document.createElement('div');
  demo.className = 'overview-proof';
  demo.innerHTML = `
    <div class="proof-container">
      <div class="proof-display">
        <div class="proof-counter" role="status" aria-live="polite" aria-atomic="true">0</div>
        <div class="proof-hint">Tap buttons or use arrow keys within controls</div>
      </div>

      <div class="proof-controls" role="group" aria-labelledby="proof-controls-label">
        <span class="proof-label" id="proof-controls-label">Record:</span>
        <button class="proof-btn proof-dec" aria-label="Decrement counter, left arrow">←</button>
        <button class="proof-btn proof-inc" aria-label="Increment counter, right arrow">→</button>
      </div>

      <div class="proof-history">
        <div class="proof-actions">
          <span class="proof-label" id="proof-timeline-label">Actions:</span>
          <div class="proof-timeline" role="log" aria-labelledby="proof-timeline-label"></div>
        </div>
      </div>

      <div class="proof-replay">
        <button class="proof-btn proof-replay-btn" aria-label="Replay events to selected step">Replay to step</button>
        <code class="proof-replay-output" role="status" aria-live="polite" aria-atomic="true">—</code>
      </div>

      <div class="proof-seek">
        <label for="proof-scrub" class="proof-label">Scrub through history (adjusts replay scope):</label>
        <input
          type="range"
          id="proof-scrub"
          min="0"
          max="0"
          value="0"
          step="1"
          aria-label="Scrub through action history to any step; Replay button shows state at selected step"
          disabled
        >
        <output for="proof-scrub" class="proof-output" id="proof-step-status" role="status">0 of 0</output>
      </div>

      <div class="proof-state">
        <span class="proof-label" id="proof-state-label">Current state:</span>
        <code class="proof-json" role="status" aria-labelledby="proof-state-label" aria-atomic="true">{"count":0}</code>
      </div>
    </div>
  `;
  host.append(demo);

  // Query DOM once
  const display = demo.querySelector('.proof-counter');
  const timeline = demo.querySelector('.proof-timeline');
  const scrub = demo.querySelector('#proof-scrub');
  const scrubOut = demo.querySelector('#proof-step-status');
  const stateCode = demo.querySelector('.proof-json');
  const replayBtn = demo.querySelector('.proof-replay-btn');
  const replayOut = demo.querySelector('.proof-replay-output');
  const decBtn = demo.querySelector('.proof-dec');
  const incBtn = demo.querySelector('.proof-inc');
  const controlsContainer = demo.querySelector('.proof-controls');

  // Single render function, triggered by engine subscription
  const render = (state, stepCount) => {
    const pos = engine.position();
    const events = engine.getEvents();

    // Display: counter value
    display.textContent = state.count;

    // State code
    stateCode.textContent = JSON.stringify(state);

    // Scrubber bounds and position
    scrub.max = String(pos.total);
    scrub.value = String(pos.step);
    scrub.disabled = pos.total === 0;
    scrubOut.textContent = `${pos.step} of ${pos.total}`;

    // Timeline: last 5 actions with accessibility info
    const recentEvents = events.slice(-5);
    timeline.innerHTML = recentEvents.length === 0
      ? '<span class="proof-empty">(no actions yet)</span>'
      : recentEvents.map((e, i) => {
          const eventNum = events.length - recentEvents.length + i + 1;
          const isActive = eventNum === pos.step;
          const icon = e.type === 'INCREMENT' ? '↑' : '↓';
          return `<span class="proof-action ${isActive ? 'active' : ''}" role="img" aria-label="Action ${eventNum}: ${e.type}">${icon}</span>`;
        }).join('');

    // Replay output cleared (ready for next replay)
    replayOut.textContent = '—';
  };

  // Dispatch helper
  const dispatch = (type) => {
    engine.dispatch(type, {});
  };

  // Button handlers
  decBtn.addEventListener('click', () => dispatch('DECREMENT'));
  incBtn.addEventListener('click', () => dispatch('INCREMENT'));

  // Keyboard support scoped to controls only
  // Only intercept arrow keys within the controls container
  const handleControlsKeydown = (event) => {
    if (event.key === 'ArrowLeft' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      dispatch('DECREMENT');
    } else if (event.key === 'ArrowRight' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      dispatch('INCREMENT');
    }
  };
  controlsContainer.addEventListener('keydown', handleControlsKeydown);

  // Scrubber (seek through history) with feedback
  scrub.addEventListener('input', () => {
    try {
      engine.seek(Number(scrub.value));
    } catch (e) {
      // Invalid seek, ignore
    }
  });

  // Replay action: show engine trace output scoped to current scrubber position
  replayBtn.addEventListener('click', () => {
    const pos = engine.position();
    const selectedStep = Number(scrub.value); // Current scrubber position
    const trace = engine.trace();

    // Show trace up to the selected step
    if (selectedStep === 0) {
      // At step 0: show initial state only
      replayOut.textContent = `Step 0: ${JSON.stringify(trace[0].state)}`;
    } else if (selectedStep > 0 && selectedStep <= trace.length - 1) {
      // At any step: show that step's state with count of actions
      const stepTrace = trace[selectedStep];
      replayOut.textContent = `Replayed ${selectedStep} action${selectedStep === 1 ? '' : 's'} → ${JSON.stringify(stepTrace.state)}`;
    } else {
      replayOut.textContent = 'No actions to replay';
    }
  });

  // Teardown cleanup
  const teardown = () => {
    controlsContainer.removeEventListener('keydown', handleControlsKeydown);
  };

  // Subscribe to engine: single render trigger
  const unsubscribe = engine.subscribe(render);

  // Initial render
  render(engine.getState(), 0);

  return { engine, demo, teardown, unsubscribe };
}
