import {validateScenarioPack} from './core/scenario-packs.js';

/**
 * Built-in Midnight Drill pack. The expected states are golden states captured
 * from the real app reducers; the same object is validated, run and exported.
 */
export const MIDNIGHT_DRILL_PACK = {
  format: 'touchcore-scenario-pack',
  version: 1,
  id: 'midnight-drill',
  title: 'Midnight Drill',
  description: 'One portable pack, two apps: a crypt ward check and an overnight probe calibration.',
  cases: [
    {
      app: 'hero-trials',
      id: 'crypt-ward',
      title: "The keeper's midnight ward",
      backstory: 'Before midnight, the keeper walks the eastern ward, wakes the moon rune, gathers focus, and sets a bone guardian to hold the crypt until dawn.',
      actions: [
        {type: 'MOVE', payload: {direction: 'right'}},
        {type: 'MOVE', payload: {direction: 'up'}},
        {type: 'FOCUS', payload: {}},
        {type: 'SUMMON', payload: {}}
      ],
      expected: [
        {step: 0, state: {x: 0, y: 4, hearts: 3, energy: 2, runestones: [], guardian: 0, wraithIdx: [], won: false, lost: false, moves: 0, level: 0, campaignDone: false, message: 'Find both moon runes, then reach the sealed portal.'}},
        {step: 1, state: {x: 1, y: 4, hearts: 3, energy: 2, runestones: [], guardian: 0, wraithIdx: [], won: false, lost: false, moves: 1, level: 0, campaignDone: false, message: 'You move one tile closer to the portal.'}},
        {step: 2, state: {x: 1, y: 3, hearts: 3, energy: 3, runestones: ['1,3'], guardian: 0, wraithIdx: [], won: false, lost: false, moves: 2, level: 0, campaignDone: false, message: 'Moon rune recovered. Your mana grows.'}},
        {step: 3, state: {x: 1, y: 3, hearts: 3, energy: 4, runestones: ['1,3'], guardian: 0, wraithIdx: [], won: false, lost: false, moves: 2, level: 0, campaignDone: false, message: 'You regain a little soul energy.'}},
        {step: 4, state: {x: 1, y: 3, hearts: 3, energy: 3, runestones: ['1,3'], guardian: 1, wraithIdx: [], won: false, lost: false, moves: 2, level: 0, campaignDone: false, message: 'Bonewright stands beside you. One trap will be blocked.'}}
      ]
    },
    {
      app: 'science-playground',
      id: 'probe-calibration',
      title: 'The overnight calibration',
      backstory: 'While the crypt sleeps, an overnight technician eases the probe to distance 5, sets the source mass to 6, and records the calibration before the morning shift.',
      actions: [
        {type: 'NUDGE', payload: {value: 0.5}},
        {type: 'NUDGE', payload: {value: 0.5}},
        {type: 'SET_MASS', payload: {value: 6}},
        {type: 'RECORD', payload: {}}
      ],
      expected: [
        {step: 0, state: {mass: 5, distance: 4, mode: 'gravity', challenge: 'double', log: [], message: 'Drag the probe or adjust the controls to explore gravity.'}},
        {step: 1, state: {mass: 5, distance: 4.5, mode: 'gravity', challenge: 'double', log: [], message: 'At source mass 5.0 and probe distance 4.5, relative signal = 0.25.'}},
        {step: 2, state: {mass: 5, distance: 5, mode: 'gravity', challenge: 'double', log: [], message: 'At source mass 5.0 and probe distance 5.0, relative signal = 0.20.'}},
        {step: 3, state: {mass: 6, distance: 5, mode: 'gravity', challenge: 'double', log: [], message: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.24.'}},
        {step: 4, state: {mass: 6, distance: 5, mode: 'gravity', challenge: 'double', log: [{mass: 6, distance: 5, signal: 0.24}], message: 'Recorded measurement 1: signal 0.24 at source mass 6.0, probe distance 5.0.'}}
      ]
    }
  ]
};

/** Validated built-in pack, ready for the runner or download. */
export function getMidnightDrillPack() {
  const result = validateScenarioPack(MIDNIGHT_DRILL_PACK);
  if (!result.ok) throw new Error('Built-in Midnight Drill pack is invalid: ' + result.error);
  return result.pack;
}

/** The exact JSON file judges can open in either app. */
export function midnightDrillJson() {
  return JSON.stringify(getMidnightDrillPack(), null, 2);
}