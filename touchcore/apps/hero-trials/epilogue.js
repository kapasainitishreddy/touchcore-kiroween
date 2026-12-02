import {LEVELS, fresh, moveHero} from './game.js';

/** Fully deterministic epilogue computation from the TouchCore event log.
 * Replays the event sequence with the real reducer, so undo/redo and full
 * replays ending in the same state produce an identical epilogue.
 * Returns null until the campaign is complete.
 * Undos and hints are intentionally absent: undo truncates the event log and
 * hints dispatch no event, so neither is derivable from getEvents().
 */
export function computeEpilogue(events, levels = LEVELS) {
  const trace = [];
  let state = fresh(0);
  for (const event of events) {
    state = moveHero(state, event);
    trace.push(state);
  }
  if (trace.length === 0 || !trace[trace.length - 1].campaignDone) return null;

  // Split the log at each NEXT: the state just before a NEXT is the completed
  // crypt, so its level index and moves counter belong to that crypt.
  const cryptStats = [];
  let segmentStart = 0;
  const closeCrypt = (endExclusive, completedState) => {
    const levelIdx = completedState.level ?? 0;
    let guardiansUsed = 0, focusUsed = 0;
    for (let j = segmentStart; j < endExclusive; j++) {
      const before = j === 0 ? fresh(0) : trace[j - 1];
      const after = trace[j];
      if (events[j].type === 'SUMMON' && !before.guardian && after.guardian) guardiansUsed++;
      if (events[j].type === 'FOCUS') focusUsed++;
    }
    cryptStats.push({
      cryptIndex: levelIdx,
      cryptName: levels[levelIdx].name,
      movesUsed: completedState.moves,
      guardiansUsed,
      focusUsed,
    });
  };
  for (let i = 0; i < events.length; i++) {
    if (events[i].type === 'NEXT' && i > 0 && trace[i].level !== trace[i - 1].level) {
      closeCrypt(i, trace[i - 1]);
      segmentStart = i + 1;
    }
  }
  closeCrypt(events.length, trace[trace.length - 1]);

  // Cumulative stats. Hearts are only ever lost on MOVE; the state message
  // records whether a trap or a wraith caused it.
  const cumStats = {totalMoves: 0, heartsLostToTraps: 0, heartsLostToWraiths: 0, guardiansRaised: 0, focusUses: 0};
  for (const c of cryptStats) {
    cumStats.totalMoves += c.movesUsed;
    cumStats.guardiansRaised += c.guardiansUsed;
    cumStats.focusUses += c.focusUsed;
  }
  for (let i = 0; i < events.length; i++) {
    if (events[i].type !== 'MOVE') continue;
    const before = i === 0 ? fresh(0) : trace[i - 1];
    const delta = before.hearts - trace[i].hearts;
    if (delta <= 0) continue;
    const message = trace[i].message || '';
    if (message.includes('wraith')) cumStats.heartsLostToWraiths += delta;
    else cumStats.heartsLostToTraps += delta;
  }

  return {cryptStats, cumStats, epilogueText: 'The last wraith fades. The crypts release you. You have conquered the darkness.'};
}
