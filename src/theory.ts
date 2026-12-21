import {
  ROOTS,
  type ChordQuality,
  type ChordSlot,
  type ResolvedChord,
  type RootNote,
  type ScaleName,
} from './types'

const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11]
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10]

const MAJOR_QUALITIES: ChordQuality[] = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim']
const MINOR_QUALITIES: ChordQuality[] = ['min', 'dim', 'maj', 'min', 'min', 'maj', 'maj']

const MAJOR_ROMANS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']
const MINOR_ROMANS = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII']

const FLAT_KEYS = new Set<RootNote>(['F', 'A#', 'D#', 'G#', 'C#'])
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export const QUALITY_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
}

export function uid(): string {
  return crypto.randomUUID()
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function rootIndex(root: RootNote): number {
  return ROOTS.indexOf(root)
}

export function prefersFlats(key: RootNote, scale: ScaleName): boolean {
  if (FLAT_KEYS.has(key)) return true
  if (scale === 'minor' && (key === 'D' || key === 'G' || key === 'C')) return true
  return false
}

export function spellPitch(pitchClass: number, key: RootNote, scale: ScaleName): string {
  const names = prefersFlats(key, scale) ? FLAT_NAMES : SHARP_NAMES
  return names[((pitchClass % 12) + 12) % 12]
}

export function displayRoot(root: RootNote, scale: ScaleName): string {
  return spellPitch(rootIndex(root), root, scale)
}

export function scaleIntervals(scale: ScaleName): number[] {
  return scale === 'major' ? MAJOR_INTERVALS : MINOR_INTERVALS
}

export function diatonicQuality(scale: ScaleName, degree: number): ChordQuality {
  const table = scale === 'major' ? MAJOR_QUALITIES : MINOR_QUALITIES
  return table[((degree % 7) + 7) % 7]
}

export function romanFor(scale: ScaleName, degree: number, quality: ChordQuality): string {
  const table = scale === 'major' ? MAJOR_ROMANS : MINOR_ROMANS
  const base = table[((degree % 7) + 7) % 7]
  const diatonic = diatonicQuality(scale, degree)
  if (quality === diatonic) return base
  if (quality === 'maj') return base.replace('°', '').toUpperCase()
  if (quality === 'min') return base.replace('°', '').toLowerCase()
  return `${base.replace('°', '').toLowerCase()}°`
}

export function chordSuffix(quality: ChordQuality): string {
  if (quality === 'min') return 'm'
  if (quality === 'dim') return 'dim'
  return ''
}

export function resolveChord(
  slot: ChordSlot,
  key: RootNote,
  scale: ScaleName,
): ResolvedChord {
  const degree = ((slot.degree % 7) + 7) % 7
  const quality = slot.quality ?? diatonicQuality(scale, degree)
  const pitchClass = (rootIndex(key) + scaleIntervals(scale)[degree]) % 12
  const rootName = spellPitch(pitchClass, key, scale)
  const midiRoot = 48 + pitchClass
  return {
    degree,
    quality,
    root: ROOTS[pitchClass],
    name: `${rootName}${chordSuffix(quality)}`,
    roman: romanFor(scale, degree, quality),
    midiRoot,
    intervals: QUALITY_INTERVALS[quality],
  }
}

export function diatonicChords(key: RootNote, scale: ScaleName): ResolvedChord[] {
  return Array.from({ length: 7 }, (_, degree) => resolveChord({ degree }, key, scale))
}

export function voiceChord(chord: ResolvedChord, bassOctave = false): number[] {
  let root = chord.midiRoot
  while (root < 52) root += 12
  while (root > 64) root -= 12
  const tones = chord.intervals.map((interval) => root + interval)
  if (bassOctave) tones.unshift(root - 12)
  return tones
}

export function bassRootMidi(chord: ResolvedChord): number {
  let midi = chord.midiRoot - 24
  while (midi < 36) midi += 12
  while (midi > 47) midi -= 12
  return midi
}

export function midiToNoteName(midi: number): string {
  const names = SHARP_NAMES
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  return `${names[pc]}${octave}`
}

export function emptySteps(): boolean[] {
  return Array.from({ length: 16 }, () => false)
}

export function clonePattern<T>(value: T): T {
  return structuredClone(value)
}

export interface ProgressionPreset {
  id: string
  label: string
  slots: ChordSlot[]
}

export function progressionPresets(scale: ScaleName): ProgressionPreset[] {
  if (scale === 'minor') {
    return [
      {
        id: 'min-1',
        label: 'i–VI–III–VII',
        slots: [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }],
      },
      {
        id: 'min-2',
        label: 'i–iv–VII–III',
        slots: [{ degree: 0 }, { degree: 3 }, { degree: 6 }, { degree: 2 }],
      },
      {
        id: 'min-3',
        label: 'i–VI–iv–V',
        slots: [{ degree: 0 }, { degree: 5 }, { degree: 3 }, { degree: 4, quality: 'maj' }],
      },
    ]
  }
  return [
    {
      id: 'maj-1',
      label: 'I–V–vi–IV',
      slots: [{ degree: 0 }, { degree: 4 }, { degree: 5 }, { degree: 3 }],
    },
    {
      id: 'maj-2',
      label: 'ii–V–I–vi',
      slots: [{ degree: 1 }, { degree: 4 }, { degree: 0 }, { degree: 5 }],
    },
    {
      id: 'maj-3',
      label: 'I–IV–vi–V',
      slots: [{ degree: 0 }, { degree: 3 }, { degree: 5 }, { degree: 4 }],
    },
  ]
}

export function fitProgression(slots: ChordSlot[], bars: number): ChordSlot[] {
  return Array.from({ length: bars }, (_, i) => clonePattern(slots[i % slots.length] ?? { degree: 0 }))
}

export function resizeChordSlots(slots: ChordSlot[], bars: number): ChordSlot[] {
  if (slots.length === bars) return slots.map((slot) => clonePattern(slot))
  return Array.from({ length: bars }, (_, i) => clonePattern(slots[i % Math.max(slots.length, 1)] ?? { degree: 0 }))
}

export function chordHits(pattern: 'sustained' | 'arpeggio' | 'gated'): boolean[] {
  const hits = emptySteps()
  if (pattern === 'sustained') {
    hits[0] = true
    return hits
  }
  if (pattern === 'arpeggio') {
    for (let i = 0; i < 16; i += 2) hits[i] = true
    return hits
  }
  for (const step of [0, 3, 6, 8, 11, 14]) hits[step] = true
  return hits
}

export function bassPreview(
  pattern: 'long' | 'pulse' | 'movement',
  chord: ResolvedChord,
  next: ResolvedChord,
): (string | null)[] {
  const steps: (string | null)[] = Array.from({ length: 16 }, () => null)
  const root = bassRootMidi(chord)
  const fifth = root + (chord.quality === 'dim' ? 6 : 7)
  const octave = root + 12
  if (pattern === 'long') {
    steps[0] = midiToNoteName(root)
    return steps
  }
  if (pattern === 'pulse') {
    for (let i = 0; i < 16; i += 2) steps[i] = midiToNoteName(root)
    return steps
  }
  const nextRoot = bassRootMidi(next)
  const approach = nextRoot === root ? fifth : nextRoot > root ? nextRoot - 1 : nextRoot + 1
  steps[0] = midiToNoteName(root)
  steps[4] = midiToNoteName(fifth)
  steps[8] = midiToNoteName(octave)
  steps[12] = midiToNoteName(approach)
  return steps
}
