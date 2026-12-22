export const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
export type RootNote = (typeof ROOTS)[number]

export type ScaleName = 'major' | 'minor'
export type ChordQuality = 'maj' | 'min' | 'dim'
export type PlaybackMode = 'loop' | 'full'
export type ChordPatternId = 'sustained' | 'arpeggio' | 'gated'
export type ChordSoundId = 'pluck' | 'pad'
export type BassPatternId = 'long' | 'pulse' | 'movement'
export type DrumLaneId = 'kick' | 'snare' | 'hat' | 'perc'
export type DrumKitId = 'poprock' | '909'
export type BarCount = 2 | 4 | 8
export type ThemeName = 'dark' | 'light'
export type MobileTab = 'chords' | 'drums' | 'bass' | 'arrange'

export interface ChordSlot {
  degree: number
  quality?: ChordQuality
}

export interface DrumPattern {
  kick: boolean[]
  snare: boolean[]
  hat: boolean[]
  perc: boolean[]
  swing: number
}

export interface GroovePreset {
  id: string
  name: string
  pattern: DrumPattern
  custom?: boolean
}

export interface TrackMix {
  volume: number
  mute: boolean
}

export interface MixerState {
  chords: TrackMix
  bass: TrackMix
  drums: TrackMix
}

export interface Section {
  id: string
  name: string
  bars: BarCount
  chords: ChordSlot[]
  drums: DrumPattern
  drumKit: DrumKitId
  chordPattern: ChordPatternId
  chordSound: ChordSoundId
  bassPattern: BassPatternId
}

export interface Song {
  id: string
  title: string
  bpm: number
  key: RootNote
  scale: ScaleName
  playbackMode: PlaybackMode
  activeSectionId: string
  selectedBar: number
  mixer: MixerState
  sections: Section[]
  updatedAt: number
}

export interface LibraryState {
  version: 1
  currentSongId: string
  songs: Song[]
  customGrooves: GroovePreset[]
  theme: ThemeName
}

export interface ResolvedChord {
  degree: number
  quality: ChordQuality
  root: RootNote
  name: string
  roman: string
  midiRoot: number
  intervals: number[]
}

export interface PlayheadState {
  playing: boolean
  sectionId: string | null
  barIndex: number
  step: number
}

export const DRUM_LANES: { id: DrumLaneId; label: string }[] = [
  { id: 'kick', label: 'Kick' },
  { id: 'snare', label: 'Snare' },
  { id: 'hat', label: 'Hi-Hat' },
  { id: 'perc', label: 'Perc' },
]

export const DRUM_KITS: { id: DrumKitId; label: string }[] = [
  { id: 'poprock', label: 'Pop / Rock' },
  { id: '909', label: '909' },
]

export const DEFAULT_DRUM_KIT: DrumKitId = 'poprock'

export const STEPS = 16
export const BPM_MIN = 60
export const BPM_MAX = 180
