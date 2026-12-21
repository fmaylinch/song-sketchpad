import type { DrumPattern, GroovePreset } from './types'
import { clonePattern, emptySteps } from './theory'

function steps(on: number[]): boolean[] {
  const row = emptySteps()
  for (const i of on) row[i] = true
  return row
}

export function makePattern(
  kick: number[],
  snare: number[],
  hat: number[],
  perc: number[],
  swing = 0,
): DrumPattern {
  return {
    kick: steps(kick),
    snare: steps(snare),
    hat: steps(hat),
    perc: steps(perc),
    swing,
  }
}

export const FACTORY_GROOVES: GroovePreset[] = [
  {
    id: 'four',
    name: 'Four on the Floor',
    pattern: makePattern(
      [0, 4, 8, 12],
      [4, 12],
      [0, 2, 4, 6, 8, 10, 12, 14],
      [14],
    ),
  },
  {
    id: 'triphop',
    name: 'Trip-Hop',
    pattern: makePattern(
      [0, 6, 10],
      [4, 12, 15],
      [0, 2, 3, 5, 6, 8, 10, 11, 13, 14],
      [7],
      0.18,
    ),
  },
  {
    id: 'indie',
    name: 'Indie Rock',
    pattern: makePattern(
      [0, 6, 8],
      [4, 12],
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      [10],
      0.04,
    ),
  },
  {
    id: 'halftime',
    name: 'Half-Time',
    pattern: makePattern(
      [0, 10],
      [8],
      [0, 2, 4, 6, 8, 10, 12, 14],
      [14],
      0.08,
    ),
  },
  {
    id: 'bossa',
    name: 'Bossa / Syncopated',
    pattern: makePattern(
      [0, 3, 6, 10, 13],
      [],
      [0, 2, 4, 6, 8, 10, 12, 14],
      [2, 5, 8, 11, 14],
      0.12,
    ),
  },
  {
    id: 'breakbeat',
    name: 'Breakbeat',
    pattern: makePattern(
      [0, 10, 13],
      [4, 7, 12],
      [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15],
      [2, 6, 10, 15],
      0.06,
    ),
  },
]

export function cloneGroove(pattern: DrumPattern): DrumPattern {
  return clonePattern(pattern)
}

export function emptyGroove(): DrumPattern {
  return {
    kick: emptySteps(),
    snare: emptySteps(),
    hat: emptySteps(),
    perc: emptySteps(),
    swing: 0,
  }
}

export function randomGroove(): DrumPattern {
  const kick = emptySteps()
  const snare = emptySteps()
  const hat = emptySteps()
  const perc = emptySteps()
  kick[0] = true
  snare[4] = true
  snare[12] = true
  for (let i = 0; i < 16; i++) {
    if (i !== 0 && Math.random() < 0.28) kick[i] = true
    if (i !== 4 && i !== 12 && Math.random() < 0.12) snare[i] = true
    hat[i] = Math.random() < 0.62
    perc[i] = Math.random() < 0.14
  }
  return { kick, snare, hat, perc, swing: Math.random() < 0.5 ? 0.08 : 0 }
}

export function grooveById(id: string): GroovePreset | undefined {
  return FACTORY_GROOVES.find((groove) => groove.id === id)
}
