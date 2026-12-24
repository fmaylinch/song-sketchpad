import { createDefaultLibrary, createDefaultSong, defaultMixer } from './defaults'
import { emptyGroove } from './grooves'
import { clamp, resizeChordSlots } from './theory'
import {
  BPM_MAX,
  BPM_MIN,
  DEFAULT_DRUM_KIT,
  ROOTS,
  type BarCount,
  type ChordSlot,
  type DrumKitId,
  type DrumPattern,
  type LibraryState,
  type RootNote,
  type Section,
  type Song,
} from './types'

const STORAGE_KEY = 'song-sketchpad:v1'

function isBarCount(value: unknown): value is BarCount {
  return value === 2 || value === 4 || value === 8
}

function asRoot(value: unknown): RootNote {
  return ROOTS.includes(value as RootNote) ? (value as RootNote) : 'A'
}

function asDrumKit(value: unknown): DrumKitId {
  return value === '909' ? '909' : DEFAULT_DRUM_KIT
}

function sanitizePattern(pattern: DrumPattern | undefined): DrumPattern {
  const fallback = emptyGroove()
  if (!pattern) return fallback
  const lane = (row: boolean[] | undefined) =>
    Array.from({ length: 16 }, (_, i) => Boolean(row?.[i]))
  return {
    kick: lane(pattern.kick),
    snare: lane(pattern.snare),
    hat: lane(pattern.hat),
    perc: lane(pattern.perc),
    swing: clamp(Number(pattern.swing) || 0, 0, 0.4),
  }
}

function sanitizeSlots(slots: ChordSlot[] | undefined, bars: BarCount): ChordSlot[] {
  const cleaned = (slots ?? []).map((slot) => ({
    degree: clamp(Number(slot.degree) || 0, 0, 6),
    quality: slot.quality,
  }))
  return resizeChordSlots(cleaned.length ? cleaned : [{ degree: 0 }], bars)
}

function sanitizeSection(section: Section, index: number): Section {
  const bars = isBarCount(section.bars) ? section.bars : 4
  return {
    id: section.id || crypto.randomUUID(),
    name: section.name?.trim() || `Section ${index + 1}`,
    bars,
    chords: sanitizeSlots(section.chords, bars),
    drums: sanitizePattern(section.drums),
    drumKit: asDrumKit(section.drumKit),
    chordPattern: section.chordPattern ?? 'sustained',
    chordSound: section.chordSound ?? 'pluck',
    bassPattern: section.bassPattern ?? 'pulse',
  }
}

export function sanitizeSong(song: Song): Song {
  const fallback = createDefaultSong()
  const sections = (song.sections?.length ? song.sections : fallback.sections).map(sanitizeSection)
  const active = sections.some((section) => section.id === song.activeSectionId)
    ? song.activeSectionId
    : sections[0].id
  const mixer = song.mixer ?? defaultMixer()
  return {
    id: song.id || crypto.randomUUID(),
    title: song.title?.trim() || 'Untitled Sketch',
    bpm: clamp(Number(song.bpm) || 96, BPM_MIN, BPM_MAX),
    key: asRoot(song.key),
    scale: song.scale === 'major' ? 'major' : 'minor',
    playbackMode: song.playbackMode === 'full' ? 'full' : 'loop',
    activeSectionId: active,
    selectedBar: clamp(Number(song.selectedBar) || 0, 0, 7),
    mixer: {
      chords: {
        volume: clamp(mixer.chords?.volume ?? 0.78, 0, 1),
        mute: Boolean(mixer.chords?.mute),
      },
      bass: {
        volume: clamp(mixer.bass?.volume ?? 0.86, 0, 1),
        mute: Boolean(mixer.bass?.mute),
      },
      drums: {
        volume: clamp(mixer.drums?.volume ?? 0.9, 0, 1),
        mute: Boolean(mixer.drums?.mute),
      },
    },
    sections,
    updatedAt: song.updatedAt || Date.now(),
  }
}

export function loadLibrary(): LibraryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultLibrary()
    const parsed = JSON.parse(raw) as LibraryState
    const songs = (parsed.songs ?? []).map(sanitizeSong)
    if (!songs.length) return createDefaultLibrary()
    const currentSongId = songs.some((song) => song.id === parsed.currentSongId)
      ? parsed.currentSongId
      : songs[0].id
    return {
      version: 1,
      currentSongId,
      songs,
      customGrooves: (parsed.customGrooves ?? []).map((groove) => ({
        id: groove.id || crypto.randomUUID(),
        name: groove.name?.trim() || 'Custom Groove',
        pattern: sanitizePattern(groove.pattern),
        custom: true,
      })),
      theme: parsed.theme === 'light' ? 'light' : 'dark',
    }
  } catch {
    return createDefaultLibrary()
  }
}

export function saveLibrary(library: LibraryState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(library))
}
