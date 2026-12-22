import { cloneGroove, grooveById } from './grooves'
import { fitProgression, resizeChordSlots, uid } from './theory'
import {
  DEFAULT_DRUM_KIT,
  type BarCount,
  type BassPatternId,
  type ChordPatternId,
  type ChordSlot,
  type ChordSoundId,
  type DrumKitId,
  type LibraryState,
  type MixerState,
  type Section,
  type Song,
} from './types'

function groove(id: string) {
  const found = grooveById(id)
  if (!found) throw new Error(`Missing groove ${id}`)
  return cloneGroove(found.pattern)
}

export function defaultMixer(): MixerState {
  return {
    chords: { volume: 0.78, mute: false },
    bass: { volume: 0.86, mute: false },
    drums: { volume: 0.9, mute: false },
  }
}

export function createSection(
  name: string,
  bars: BarCount,
  chords: ChordSlot[],
  grooveId: string,
  chordPattern: ChordPatternId,
  chordSound: ChordSoundId,
  bassPattern: BassPatternId,
  drumKit: DrumKitId = DEFAULT_DRUM_KIT,
): Section {
  return {
    id: uid(),
    name,
    bars,
    chords: fitProgression(chords, bars),
    drums: groove(grooveId),
    drumKit,
    chordPattern,
    chordSound,
    bassPattern,
  }
}

export function createDefaultSong(title = 'Midnight Sketch'): Song {
  const sections = [
    createSection(
      'Intro',
      4,
      [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }],
      'halftime',
      'sustained',
      'pad',
      'long',
    ),
    createSection(
      'Verse',
      4,
      [{ degree: 0 }, { degree: 3 }, { degree: 6 }, { degree: 2 }],
      'indie',
      'arpeggio',
      'pluck',
      'pulse',
    ),
    createSection(
      'Chorus',
      4,
      [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }],
      'four',
      'gated',
      'pluck',
      'pulse',
    ),
    createSection(
      'Bridge',
      4,
      [{ degree: 0 }, { degree: 5 }, { degree: 3 }, { degree: 4, quality: 'maj' }],
      'triphop',
      'sustained',
      'pad',
      'movement',
    ),
  ]

  return {
    id: uid(),
    title,
    bpm: 96,
    key: 'A',
    scale: 'minor',
    playbackMode: 'loop',
    activeSectionId: sections[0].id,
    selectedBar: 0,
    mixer: defaultMixer(),
    sections,
    updatedAt: Date.now(),
  }
}

export function duplicateSection(section: Section, name?: string): Section {
  return {
    ...structuredClone(section),
    id: uid(),
    name: name ?? `${section.name} Copy`,
  }
}

export function duplicateSong(song: Song, title?: string): Song {
  const copy = structuredClone(song)
  copy.id = uid()
  copy.title = title ?? `${song.title} Copy`
  copy.updatedAt = Date.now()
  const idMap = new Map<string, string>()
  copy.sections = copy.sections.map((section) => {
    const nextId = uid()
    idMap.set(section.id, nextId)
    return { ...section, id: nextId }
  })
  copy.activeSectionId = idMap.get(song.activeSectionId) ?? copy.sections[0].id
  return copy
}

export function resizeSectionBars(section: Section, bars: BarCount): Section {
  return {
    ...section,
    bars,
    chords: resizeChordSlots(section.chords, bars),
  }
}

export function createDefaultLibrary(): LibraryState {
  const song = createDefaultSong()
  return {
    version: 1,
    currentSongId: song.id,
    songs: [song],
    customGrooves: [],
    theme: 'dark',
  }
}

export function blankSection(index: number): Section {
  return createSection(
    `Section ${index}`,
    4,
    [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }],
    'four',
    'sustained',
    'pluck',
    'pulse',
  )
}
