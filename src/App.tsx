import { useEffect, useMemo, useRef, useState } from 'react'
import { loadEngine, peekEngine } from './audio/loadEngine'
import {
  ArrangePanel,
  BassTrackPanel,
  ChordTrackPanel,
  DesktopArrangeBar,
  DrumTrackPanel,
  HarmonyPanel,
  SectionStrip,
  SketchMenu,
  TransportBar,
} from './components/panels'
import {
  blankSection,
  createDefaultSong,
  duplicateSection,
  duplicateSong,
  resizeSectionBars,
} from './defaults'
import { cloneGroove, emptyGroove, randomGroove } from './grooves'
import { loadLibrary, saveLibrary } from './storage'
import { clamp, fitProgression, resolveChord, uid } from './theory'
import {
  BPM_MAX,
  BPM_MIN,
  type BarCount,
  type DrumKitId,
  type DrumLaneId,
  type LibraryState,
  type MobileTab,
  type PlayheadState,
  type RootNote,
  type ScaleName,
  type Section,
  type Song,
} from './types'

function currentSong(library: LibraryState): Song {
  return library.songs.find((song) => song.id === library.currentSongId) ?? library.songs[0]
}

function activeSection(song: Song): Section {
  return song.sections.find((section) => section.id === song.activeSectionId) ?? song.sections[0]
}

export default function App() {
  const [library, setLibrary] = useState<LibraryState>(() => loadLibrary())
  const [playing, setPlaying] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [tab, setTab] = useState<MobileTab>('chords')
  const [playhead, setPlayhead] = useState<PlayheadState>({
    playing: false,
    sectionId: null,
    barIndex: 0,
    step: 0,
  })

  const song = currentSong(library)
  const section = activeSection(song)
  const songRef = useRef(song)
  const togglePlayRef = useRef<() => Promise<void>>(async () => {})
  const togglingRef = useRef(false)

  useEffect(() => {
    songRef.current = song
  }, [song])

  useEffect(() => {
    document.documentElement.dataset.theme = library.theme
    const timer = window.setTimeout(() => saveLibrary(library), 120)
    return () => window.clearTimeout(timer)
  }, [library])

  const bindEngine = async () => {
    const engine = await loadEngine()
    engine.bind({
      getSong: () => songRef.current,
      onPlayhead: (next) => {
        const live = peekEngine()
        if (next.playing && live && !live.isPlaying()) return
        setPlayhead(next)
        setPlaying(next.playing)
      },
    })
    return engine
  }

  useEffect(() => {
    peekEngine()?.applyMixer(song.mixer)
    peekEngine()?.setBpm(song.bpm)
  }, [song.mixer, song.bpm])

  useEffect(() => {
    const unlock = () => {
      void bindEngine().then((engine) => engine.unlock())
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      event.preventDefault()
      void togglePlayRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const updateSong = (updater: (song: Song) => Song) => {
    setLibrary((prev) => {
      const songs = prev.songs.map((item) =>
        item.id === prev.currentSongId ? { ...updater(item), updatedAt: Date.now() } : item,
      )
      return { ...prev, songs }
    })
  }

  const updateSection = (sectionId: string, updater: (section: Section) => Section) => {
    updateSong((current) => ({
      ...current,
      sections: current.sections.map((item) => (item.id === sectionId ? updater(item) : item)),
    }))
  }

  const togglePlay = async () => {
    if (togglingRef.current) return
    togglingRef.current = true
    try {
      const engine = await bindEngine()
      await engine.unlock()
      if (engine.isPlaying()) {
        engine.stop()
        setPlaying(false)
        setPlayhead({
          playing: false,
          sectionId: songRef.current.activeSectionId,
          barIndex: 0,
          step: 0,
        })
        return
      }
      await engine.play()
      setPlaying(true)
    } finally {
      togglingRef.current = false
    }
  }

  useEffect(() => {
    togglePlayRef.current = togglePlay
  })

  const selectSection = (id: string) => {
    updateSong((current) => {
      const next = current.sections.find((item) => item.id === id) ?? current.sections[0]
      return {
        ...current,
        activeSectionId: next.id,
        selectedBar: clamp(current.selectedBar, 0, next.bars - 1),
      }
    })
  }

  const addSection = () => {
    updateSong((current) => {
      const next = blankSection(current.sections.length + 1)
      return {
        ...current,
        sections: [...current.sections, next],
        activeSectionId: next.id,
        selectedBar: 0,
      }
    })
  }

  const moveSection = (id: string, direction: -1 | 1) => {
    updateSong((current) => {
      const index = current.sections.findIndex((item) => item.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= current.sections.length) return current
      const sections = [...current.sections]
      const [moved] = sections.splice(index, 1)
      sections.splice(target, 0, moved)
      return { ...current, sections }
    })
  }

  const deleteSection = (id: string) => {
    updateSong((current) => {
      if (current.sections.length === 1) return current
      const sections = current.sections.filter((item) => item.id !== id)
      const activeSectionId =
        current.activeSectionId === id ? sections[0].id : current.activeSectionId
      return { ...current, sections, activeSectionId, selectedBar: 0 }
    })
  }

  const harmonyProps = useMemo(
    () => ({
      song,
      section,
      playhead,
      onAudition: (degree: number) => {
        const nextSection = {
          ...section,
          chords: section.chords.map((slot, index) =>
            index === song.selectedBar ? { degree } : slot,
          ),
        }
        const chord = resolveChord({ degree }, song.key, song.scale)
        void bindEngine().then((engine) => engine.auditionChord(song, nextSection, chord))
        updateSong((current) => ({
          ...current,
          selectedBar: (current.selectedBar + 1) % section.bars,
          sections: current.sections.map((item) =>
            item.id === section.id ? nextSection : item,
          ),
        }))
      },
      onSelectBar: (index: number) => updateSong((current) => ({ ...current, selectedBar: index })),
      onPreset: (slots: Section['chords']) =>
        updateSection(section.id, (current) => ({
          ...current,
          chords: fitProgression(slots, current.bars),
        })),
    }),
    [song, section, playhead],
  )

  const chordPanel = (
    <ChordTrackPanel
      song={song}
      section={section}
      playhead={playhead}
      onPattern={(chordPattern) => updateSection(section.id, (current) => ({ ...current, chordPattern }))}
      onSound={(chordSound) => updateSection(section.id, (current) => ({ ...current, chordSound }))}
      onVolume={(volume) =>
        updateSong((current) => ({
          ...current,
          mixer: { ...current.mixer, chords: { ...current.mixer.chords, volume } },
        }))
      }
      onMute={() =>
        updateSong((current) => ({
          ...current,
          mixer: {
            ...current.mixer,
            chords: { ...current.mixer.chords, mute: !current.mixer.chords.mute },
          },
        }))
      }
    />
  )

  const bassPanel = (
    <BassTrackPanel
      song={song}
      section={section}
      playhead={playhead}
      onPattern={(bassPattern) => updateSection(section.id, (current) => ({ ...current, bassPattern }))}
      onVolume={(volume) =>
        updateSong((current) => ({
          ...current,
          mixer: { ...current.mixer, bass: { ...current.mixer.bass, volume } },
        }))
      }
      onMute={() =>
        updateSong((current) => ({
          ...current,
          mixer: {
            ...current.mixer,
            bass: { ...current.mixer.bass, mute: !current.mixer.bass.mute },
          },
        }))
      }
    />
  )

  const drumPanel = (
    <DrumTrackPanel
      song={song}
      section={section}
      playhead={playhead}
      customGrooves={library.customGrooves}
      onToggle={(lane: DrumLaneId, step: number) =>
        updateSection(section.id, (current) => {
          const drums = cloneGroove(current.drums)
          drums[lane][step] = !drums[lane][step]
          return { ...current, drums }
        })
      }
      onLoad={(pattern) =>
        updateSection(section.id, (current) => ({ ...current, drums: cloneGroove(pattern) }))
      }
      onClear={() => updateSection(section.id, (current) => ({ ...current, drums: emptyGroove() }))}
      onRandom={() => updateSection(section.id, (current) => ({ ...current, drums: randomGroove() }))}
      onSave={() => {
        const name = window.prompt('Name this groove', `${section.name} Groove`)
        if (!name?.trim()) return
        setLibrary((prev) => ({
          ...prev,
          customGrooves: [
            ...prev.customGrooves,
            { id: uid(), name: name.trim(), pattern: cloneGroove(section.drums), custom: true },
          ],
        }))
      }}
      onKit={(drumKit: DrumKitId) => {
        updateSection(section.id, (current) => ({ ...current, drumKit }))
        void bindEngine().then((engine) =>
          engine.auditionDrum(songRef.current, { ...section, drumKit }, 'kick'),
        )
      }}
      onAuditionLane={(lane: DrumLaneId) => {
        void bindEngine().then((engine) => engine.auditionDrum(songRef.current, section, lane))
      }}
      onVolume={(volume) =>
        updateSong((current) => ({
          ...current,
          mixer: { ...current.mixer, drums: { ...current.mixer.drums, volume } },
        }))
      }
      onMute={() =>
        updateSong((current) => ({
          ...current,
          mixer: {
            ...current.mixer,
            drums: { ...current.mixer.drums, mute: !current.mixer.drums.mute },
          },
        }))
      }
    />
  )

  return (
    <div className="app">
      <TransportBar
        song={song}
        playing={playing}
        theme={library.theme}
        onTitle={(title) => updateSong((current) => ({ ...current, title }))}
        onPlayToggle={() => void togglePlay()}
        onBpm={(bpm) => updateSong((current) => ({ ...current, bpm: clamp(bpm || BPM_MIN, BPM_MIN, BPM_MAX) }))}
        onKey={(key: RootNote) => updateSong((current) => ({ ...current, key }))}
        onScale={(scale: ScaleName) => updateSong((current) => ({ ...current, scale }))}
        onMode={() =>
          updateSong((current) => ({
            ...current,
            playbackMode: current.playbackMode === 'loop' ? 'full' : 'loop',
          }))
        }
        onTheme={() =>
          setLibrary((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
        }
        onMenu={() => setMenuOpen((open) => !open)}
      />

      {menuOpen && (
        <SketchMenu
          songs={library.songs}
          currentId={library.currentSongId}
          onClose={() => setMenuOpen(false)}
          onLoad={(id) => {
            peekEngine()?.stop()
            setPlaying(false)
            setLibrary((prev) => ({ ...prev, currentSongId: id }))
            setMenuOpen(false)
          }}
          onNew={() => {
            peekEngine()?.stop()
            setPlaying(false)
            const next = createDefaultSong(`Sketch ${library.songs.length + 1}`)
            setLibrary((prev) => ({
              ...prev,
              currentSongId: next.id,
              songs: [...prev.songs, next],
            }))
            setMenuOpen(false)
          }}
          onDuplicate={() => {
            const copy = duplicateSong(song)
            setLibrary((prev) => ({
              ...prev,
              currentSongId: copy.id,
              songs: [...prev.songs, copy],
            }))
            setMenuOpen(false)
          }}
          onDelete={() => {
            peekEngine()?.stop()
            setPlaying(false)
            setLibrary((prev) => {
              const songs = prev.songs.filter((item) => item.id !== prev.currentSongId)
              if (!songs.length) {
                const fresh = createDefaultSong()
                return { ...prev, songs: [fresh], currentSongId: fresh.id }
              }
              return { ...prev, songs, currentSongId: songs[0].id }
            })
            setMenuOpen(false)
          }}
        />
      )}

      <SectionStrip song={song} playhead={playhead} onSelect={selectSection} onAdd={addSection} />

      <DesktopArrangeBar
        section={section}
        canDelete={song.sections.length > 1}
        onRename={(name) => updateSection(section.id, (current) => ({ ...current, name }))}
        onBars={(bars: BarCount) => {
          updateSection(section.id, (current) => resizeSectionBars(current, bars))
          updateSong((current) => ({ ...current, selectedBar: clamp(current.selectedBar, 0, bars - 1) }))
        }}
        onDuplicate={() =>
          updateSong((current) => {
            const copy = duplicateSection(section)
            const index = current.sections.findIndex((item) => item.id === section.id)
            const sections = [...current.sections]
            sections.splice(index + 1, 0, copy)
            return { ...current, sections, activeSectionId: copy.id }
          })
        }
        onMove={(direction) => moveSection(section.id, direction)}
        onDelete={() => deleteSection(section.id)}
      />

      <main className="workspace">
        <HarmonyPanel {...harmonyProps} />
        {chordPanel}
        {bassPanel}
        {drumPanel}
      </main>

      <main className="mobile-main">
        {tab === 'chords' && (
          <>
            <HarmonyPanel {...harmonyProps} />
            {chordPanel}
          </>
        )}
        {tab === 'drums' && drumPanel}
        {tab === 'bass' && bassPanel}
        {tab === 'arrange' && (
          <ArrangePanel
            song={song}
            onSelect={selectSection}
            onRename={(id, name) => updateSection(id, (current) => ({ ...current, name }))}
            onBars={(id, bars) => {
              updateSection(id, (current) => resizeSectionBars(current, bars))
              if (id === song.activeSectionId) {
                updateSong((current) => ({
                  ...current,
                  selectedBar: clamp(current.selectedBar, 0, bars - 1),
                }))
              }
            }}
            onDuplicate={(id) =>
              updateSong((current) => {
                const source = current.sections.find((item) => item.id === id)
                if (!source) return current
                const copy = duplicateSection(source)
                const index = current.sections.findIndex((item) => item.id === id)
                const sections = [...current.sections]
                sections.splice(index + 1, 0, copy)
                return { ...current, sections, activeSectionId: copy.id }
              })
            }
            onMove={moveSection}
            onDelete={deleteSection}
            onAdd={addSection}
          />
        )}
      </main>

      <nav className="mobile-tabs">
        {(
          [
            ['chords', 'Chords'],
            ['drums', 'Drums'],
            ['bass', 'Bass'],
            ['arrange', 'Arrange'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}
