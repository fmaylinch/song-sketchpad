import { useEffect, useMemo, useRef, useState } from 'react'
import { loadEngine, peekEngine } from './audio/loadEngine'
import { authClient } from './auth'
import {
  createCloudProject,
  deleteCloudProject,
  listCloudProjects,
  songFromProject,
  updateCloudProject,
  type SyncStatus,
} from './cloud'
import { AuthModal } from './components/AccountControl'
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
import { loadLibrary, sanitizeSong, saveLibrary } from './storage'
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
  if (!authClient) {
    return <SketchpadApp session={{ data: null, isPending: false }} />
  }
  return <AuthenticatedSketchpad />
}

function AuthenticatedSketchpad() {
  const session = authClient!.useSession()
  return <SketchpadApp session={session} />
}

function SketchpadApp({
  session,
}: {
  session: { data: { user?: { email?: string | null } | null } | null; isPending?: boolean }
}) {
  const [library, setLibrary] = useState<LibraryState>(() => loadLibrary())
  const [playing, setPlaying] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [tab, setTab] = useState<MobileTab>('chords')
  const [playhead, setPlayhead] = useState<PlayheadState>({
    playing: false,
    sectionId: null,
    barIndex: 0,
    step: 0,
  })
  const userEmail = session.data?.user?.email ?? null
  const signedIn = Boolean(session.data?.user)
  const sessionPending = Boolean(session.isPending)
  const [cloudReady, setCloudReady] = useState(false)
  const [cloudIds, setCloudIds] = useState<string[]>([])
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)

  const song = currentSong(library)
  const section = activeSection(song)
  const songRef = useRef(song)
  const togglePlayRef = useRef<() => Promise<void>>(async () => {})
  const togglingRef = useRef(false)
  const signedInRef = useRef(signedIn)
  const cloudIdsRef = useRef(cloudIds)
  const skipCloudSaveRef = useRef(false)
  const wasSignedInRef = useRef(false)
  const localSongsRef = useRef(loadLibrary().songs)

  useEffect(() => {
    songRef.current = song
  }, [song])

  useEffect(() => {
    signedInRef.current = signedIn
  }, [signedIn])

  useEffect(() => {
    cloudIdsRef.current = cloudIds
  }, [cloudIds])

  useEffect(() => {
    document.documentElement.dataset.theme = library.theme
    const timer = window.setTimeout(() => {
      if (!signedInRef.current) {
        saveLibrary(library)
        localSongsRef.current = library.songs
        return
      }
      const local = loadLibrary()
      saveLibrary({
        ...local,
        theme: library.theme,
        customGrooves: library.customGrooves,
        currentSongId: library.currentSongId,
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [library])

  useEffect(() => {
    if (sessionPending) return
    if (!signedIn) {
      if (wasSignedInRef.current) {
        setCloudReady(false)
        setCloudIds([])
        setSyncStatus('idle')
        setSyncError(null)
        setLibrary(loadLibrary())
      }
      wasSignedInRef.current = false
      return
    }

    wasSignedInRef.current = true
    localSongsRef.current = loadLibrary().songs
    let cancelled = false
    skipCloudSaveRef.current = true
    void listCloudProjects()
      .then((projects) => {
        if (cancelled) return
        const local = loadLibrary()
        const cloudSongs = projects.map((project) => songFromProject(project, sanitizeSong))
        const cloudIdSet = new Set(cloudSongs.map((item) => item.id))
        const unsynced = local.songs.filter((item) => !cloudIdSet.has(item.id))
        const songs = cloudSongs.length ? [...cloudSongs, ...unsynced] : local.songs
        const currentSongId = songs.some((item) => item.id === local.currentSongId)
          ? local.currentSongId
          : songs[0].id
        setLibrary((prev) => ({ ...prev, songs, currentSongId }))
        setCloudIds(cloudSongs.map((item) => item.id))
        setCloudReady(true)
        setSyncStatus(cloudSongs.length ? 'saved' : 'idle')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setCloudReady(true)
        setSyncStatus('error')
        setSyncError(error instanceof Error ? error.message : 'Could not load cloud projects')
      })
      .finally(() => {
        window.setTimeout(() => {
          skipCloudSaveRef.current = false
        }, 0)
      })

    return () => {
      cancelled = true
    }
  }, [signedIn, sessionPending])

  useEffect(() => {
    if (!signedIn || !cloudReady || skipCloudSaveRef.current) return
    const current = song
    const timer = window.setTimeout(() => {
      setSyncStatus('saving')
      const known = cloudIdsRef.current.includes(current.id)
      const request = known ? updateCloudProject(current) : createCloudProject(current)
      void request
        .then(() => {
          setCloudIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]))
          setSyncStatus('saved')
          setSyncError(null)
        })
        .catch((error: unknown) => {
          setSyncStatus('error')
          setSyncError(error instanceof Error ? error.message : 'Could not save project')
        })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [song, signedIn, cloudReady])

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
        accountEmail={userEmail}
        syncLabel={
          signedIn
            ? syncStatus === 'saving'
              ? 'Saving…'
              : syncStatus === 'saved'
                ? 'Cloud saved'
                : syncStatus === 'error'
                  ? 'Sync failed · Retry'
                  : cloudReady
                    ? null
                    : 'Loading cloud…'
            : null
        }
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
        onAccount={() => setAccountOpen(true)}
        onSyncRetry={() => {
          if (syncStatus !== 'error') return
          setSyncStatus('saving')
          const current = songRef.current
          const known = cloudIdsRef.current.includes(current.id)
          const request = known ? updateCloudProject(current) : createCloudProject(current)
          void request
            .then(() => {
              setCloudIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]))
              setSyncStatus('saved')
              setSyncError(null)
            })
            .catch((error: unknown) => {
              setSyncStatus('error')
              setSyncError(error instanceof Error ? error.message : 'Could not save project')
            })
        }}
      />

      {accountOpen && (
        <AuthModal open={accountOpen} email={userEmail} onClose={() => setAccountOpen(false)} />
      )}

      {menuOpen && (
        <SketchMenu
          songs={library.songs}
          currentId={library.currentSongId}
          cloudEnabled={signedIn}
          unsyncedCount={
            signedIn
              ? library.songs.filter((item) => !cloudIds.includes(item.id)).length
              : 0
          }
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
            if (signedInRef.current) {
              void createCloudProject(next)
                .then(() => {
                  setCloudIds((prev) => [...prev, next.id])
                  setSyncStatus('saved')
                })
                .catch((error: unknown) => {
                  setSyncStatus('error')
                  setSyncError(error instanceof Error ? error.message : 'Could not create project')
                })
            }
            setMenuOpen(false)
          }}
          onDuplicate={() => {
            const copy = duplicateSong(song)
            setLibrary((prev) => ({
              ...prev,
              currentSongId: copy.id,
              songs: [...prev.songs, copy],
            }))
            if (signedInRef.current) {
              void createCloudProject(copy)
                .then(() => {
                  setCloudIds((prev) => [...prev, copy.id])
                  setSyncStatus('saved')
                })
                .catch((error: unknown) => {
                  setSyncStatus('error')
                  setSyncError(error instanceof Error ? error.message : 'Could not duplicate project')
                })
            }
            setMenuOpen(false)
          }}
          onRename={() => {
            const next = window.prompt('Rename sketch', song.title)
            if (!next?.trim()) return
            updateSong((current) => ({ ...current, title: next.trim() }))
          }}
          onDelete={() => {
            peekEngine()?.stop()
            setPlaying(false)
            const deletedId = library.currentSongId
            setLibrary((prev) => {
              const songs = prev.songs.filter((item) => item.id !== prev.currentSongId)
              if (!songs.length) {
                const fresh = createDefaultSong()
                if (signedInRef.current) {
                  void createCloudProject(fresh)
                    .then(() => setCloudIds((prev) => [...prev.filter((id) => id !== deletedId), fresh.id]))
                    .catch((error: unknown) => {
                      setSyncStatus('error')
                      setSyncError(error instanceof Error ? error.message : 'Could not create project')
                    })
                }
                return { ...prev, songs: [fresh], currentSongId: fresh.id }
              }
              return { ...prev, songs, currentSongId: songs[0].id }
            })
            if (signedInRef.current) {
              void deleteCloudProject(deletedId)
                .then(() => setCloudIds((prev) => prev.filter((id) => id !== deletedId)))
                .catch((error: unknown) => {
                  setSyncStatus('error')
                  setSyncError(error instanceof Error ? error.message : 'Could not delete project')
                })
            }
            setMenuOpen(false)
          }}
          onSyncLocal={() => {
            const pending = library.songs.filter((item) => !cloudIds.includes(item.id))
            setSyncStatus('saving')
            void Promise.all(pending.map((item) => createCloudProject(item)))
              .then(() => {
                setCloudIds((prev) => [...new Set([...prev, ...pending.map((item) => item.id)])])
                setSyncStatus('saved')
                setSyncError(null)
              })
              .catch((error: unknown) => {
                setSyncStatus('error')
                setSyncError(error instanceof Error ? error.message : 'Could not sync local sketches')
              })
          }}
        />
      )}

      {syncError && signedIn && syncStatus === 'error' && (
        <div className="sync-error" role="status">
          {syncError}
        </div>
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
