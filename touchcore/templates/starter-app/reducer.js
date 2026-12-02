/**
 * Starter app domain logic: deliberately tiny so the engine pattern is the lesson.
 * A "lantern watch": stoke the flame, and it burns down over time.
 * Pure functions only - no DOM, no storage, no globals.
 */
export const initialState = { flame: 3, log: [] };

export function reducer(state, event) {
  switch (event.type) {
    case 'STOKE':
      return {
        flame: Math.min(9, state.flame + event.payload.amount),
        log: [`Stoked +${event.payload.amount} -> ${Math.min(9, state.flame + event.payload.amount)}`, ...state.log].slice(0, 8),
      };
    case 'BURN':
      return {
        flame: Math.max(0, state.flame - 1),
        log: [`Burned down -> ${Math.max(0, state.flame - 1)}`, ...state.log].slice(0, 8),
      };
    default:
      return state;
  }
}

export function validate(type, payload) {
  if (type === 'STOKE') return Number.isInteger(payload.amount) && payload.amount >= 1 && payload.amount <= 5;
  if (type === 'BURN') return true;
  return false;
}
