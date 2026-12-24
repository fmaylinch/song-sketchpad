import { FACTORY_GROOVES } from '../grooves'
import {
  bassPreview,
  chordHits,
  diatonicChords,
  displayRoot,
  progressionPresets,
  resolveChord,
} from '../theory'
import {
  BPM_MAX,
  BPM_MIN,
  DRUM_KITS,
  DRUM_LANES,
  ROOTS,
  type BassPatternId,
  type ChordPatternId,
  type ChordSoundId,
  type DrumKitId,
  type DrumLaneId,
  type DrumPattern,
  type GroovePreset,
  type PlayheadState,
  type RootNote,
  type ScaleName,
  type Section,
  type Song,
} from '../types'

interface TransportProps {
  song: Song
  playing: boolean
  theme: 'dark' | 'light'
  syncLabel?: string | null
  accountEmail?: string | null
  onTitle: (title: string) => void
  onPlayToggle: () => void
  onBpm: (bpm: number) => void
  onKey: (key: RootNote) => void
  onScale: (scale: ScaleName) => void
  onMode: () => void
  onTheme: () => void
  onMenu: () => void
  onAccount: () => void
  onSyncRetry?: () => void
}

export function TransportBar({
  song,
  playing,
  theme,
  syncLabel,
  accountEmail,
  onTitle,
  onPlayToggle,
  onBpm,
  onKey,
  onScale,
  onMode,
  onTheme,
  onMenu,
  onAccount,
  onSyncRetry,
}: TransportProps) {
  return (
    <header className="transport">
      <div className="transport-row">
        <button
          className={`play-btn ${playing ? 'playing' : ''}`}
          onClick={onPlayToggle}
          aria-label={playing ? 'Stop' : 'Play'}
        >
          {playing ? '■' : '▶'}
        </button>
        <div className="brand">
          <small>Song Sketchpad</small>
          <input
            className="title-input"
            value={song.title}
            onChange={(event) => onTitle(event.target.value)}
            aria-label="Song title"
          />
          {syncLabel && (
            <button
              className={`sync-badge ${syncLabel === 'Cloud saved' ? 'ok' : ''} ${syncLabel.startsWith('Sync') || syncLabel.includes('Retry') ? 'error' : ''}`}
              onClick={onSyncRetry}
              type="button"
            >
              {syncLabel}
            </button>
          )}
        </div>
        <button
          className={`account-btn ${accountEmail ? 'signed-in' : ''}`}
          onClick={onAccount}
          aria-label={accountEmail ? `Account ${accountEmail}` : 'Sign in'}
          title={accountEmail ?? 'Sign in'}
        >
          {accountEmail ? accountEmail.slice(0, 1).toUpperCase() : 'Sign in'}
        </button>
        <button className="icon-btn" onClick={onTheme} aria-label="Toggle theme">
          {theme === 'dark' ? '☾' : '☀'}
        </button>
        <button className="icon-btn" onClick={onMenu} aria-label="Sketch menu">
          ☰
        </button>
      </div>
      <div className="transport-row secondary">
        <div className="bpm-box">
          <div className="stepper">
            <button onClick={() => onBpm(song.bpm - 1)} aria-label="Decrease BPM">
              −
            </button>
            <input
              className="mono"
              type="number"
              min={BPM_MIN}
              max={BPM_MAX}
              value={song.bpm}
              onChange={(event) => onBpm(Number(event.target.value))}
              aria-label="BPM"
            />
            <button onClick={() => onBpm(song.bpm + 1)} aria-label="Increase BPM">
              +
            </button>
          </div>
          <input
            type="range"
            min={BPM_MIN}
            max={BPM_MAX}
            value={song.bpm}
            onChange={(event) => onBpm(Number(event.target.value))}
            aria-label="BPM slider"
          />
        </div>
        <div className="key-box">
          <select
            value={song.key}
            onChange={(event) => onKey(event.target.value as RootNote)}
            aria-label="Key"
          >
            {ROOTS.map((root) => (
              <option key={root} value={root}>
                {displayRoot(root, song.scale)}
              </option>
            ))}
          </select>
          <select
            value={song.scale}
            onChange={(event) => onScale(event.target.value as ScaleName)}
            aria-label="Scale"
          >
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </div>
        <button className={`chip ${song.playbackMode === 'loop' ? 'active' : ''}`} onClick={onMode}>
          {song.playbackMode === 'loop' ? 'Loop Section' : 'Full Song'}
        </button>
      </div>
    </header>
  )
}

export function SectionStrip({
  song,
  playhead,
  onSelect,
  onAdd,
}: {
  song: Song
  playhead: PlayheadState
  onSelect: (id: string) => void
  onAdd: () => void
}) {
  return (
    <div className="section-strip">
      {song.sections.map((section) => {
        const live = playhead.playing && playhead.sectionId === section.id
        return (
          <button
            key={section.id}
            className={`section-pill ${song.activeSectionId === section.id ? 'active' : ''}`}
            onClick={() => onSelect(section.id)}
          >
            <span>{section.name}</span>
            <small>
              {section.bars} bars{live ? ` · bar ${playhead.barIndex + 1}` : ''}
            </small>
          </button>
        )
      })}
      <button className="section-pill" onClick={onAdd}>
        <span>+ Add</span>
        <small>Section</small>
      </button>
    </div>
  )
}

export function HarmonyPanel({
  song,
  section,
  playhead,
  onAudition,
  onSelectBar,
  onPreset,
}: {
  song: Song
  section: Section
  playhead: PlayheadState
  onAudition: (degree: number) => void
  onSelectBar: (index: number) => void
  onPreset: (slots: Section['chords']) => void
}) {
  const chords = diatonicChords(song.key, song.scale)
  const liveBar =
    playhead.playing && playhead.sectionId === section.id ? playhead.barIndex : -1

  return (
    <section className="panel harmony">
      <div className="panel-head">
        <h2>
          {displayRoot(song.key, song.scale)} {song.scale === 'minor' ? 'Minor' : 'Major'} · Diatonic
          chords
        </h2>
      </div>
      <div className="diatonic">
        {chords.map((chord) => (
          <button
            key={chord.degree}
            className={`pad ${section.chords[song.selectedBar]?.degree === chord.degree && !section.chords[song.selectedBar]?.quality ? 'active' : ''}`}
            onClick={() => onAudition(chord.degree)}
          >
            <strong>{chord.name}</strong>
            <small>{chord.roman}</small>
          </button>
        ))}
      </div>
      <div className="preset-row" style={{ marginTop: 10 }}>
        {progressionPresets(song.scale).map((preset) => (
          <button key={preset.id} className="chip" onClick={() => onPreset(preset.slots)}>
            {preset.label}
          </button>
        ))}
      </div>
      <div className="bars" style={{ marginTop: 12 }}>
        {section.chords.map((slot, index) => {
          const chord = resolveChord(slot, song.key, song.scale)
          const playing = liveBar === index
          const progress = playing ? ((playhead.step + 1) / 16) * 100 : 0
          return (
            <button
              key={`${section.id}-${index}`}
              className={`bar-slot ${song.selectedBar === index ? 'selected' : ''} ${playing ? 'playing' : ''}`}
              onClick={() => onSelectBar(index)}
            >
              <div className="bar-num">{index + 1}</div>
              <div className="name">{chord.name}</div>
              <div className="roman">{chord.roman}</div>
              <div className="beat-track">
                <div className="beat-fill" style={{ width: `${progress}%` }} />
              </div>
            </button>
          )
        })}
      </div>
      <p className="hint">Tap a chord to hear it and drop it into the selected bar.</p>
    </section>
  )
}

export function ChordTrackPanel({
  song,
  section,
  playhead,
  onPattern,
  onSound,
  onVolume,
  onMute,
}: {
  song: Song
  section: Section
  playhead: PlayheadState
  onPattern: (pattern: ChordPatternId) => void
  onSound: (sound: ChordSoundId) => void
  onVolume: (volume: number) => void
  onMute: () => void
}) {
  const hits = chordHits(section.chordPattern)
  const live = playhead.playing && playhead.sectionId === section.id
  return (
    <section className="panel chords-panel">
      <div className="panel-head">
        <h2>Chords</h2>
        <div className="mix">
          <button className={`chip mute ${song.mixer.chords.mute ? 'on' : ''}`} onClick={onMute}>
            {song.mixer.chords.mute ? 'Muted' : 'Mute'}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={song.mixer.chords.volume}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="Chord volume"
          />
        </div>
      </div>
      <div className="pattern-row">
        {(
          [
            ['sustained', 'Sustained'],
            ['arpeggio', 'Arpeggio'],
            ['gated', 'Short Gated'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`chip ${section.chordPattern === id ? 'active' : ''}`}
            onClick={() => onPattern(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="pattern-row" style={{ marginTop: 8 }}>
        {(
          [
            ['pluck', 'Pluck / Piano'],
            ['pad', 'Warm Pad / Strings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`chip ${section.chordSound === id ? 'active' : ''}`}
            onClick={() => onSound(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="preview" style={{ marginTop: 12 }}>
        {hits.map((hit, step) => (
          <span key={step} className={`${hit ? 'on' : ''} ${live && playhead.step === step ? 'now' : ''}`} />
        ))}
      </div>
    </section>
  )
}

export function BassTrackPanel({
  song,
  section,
  playhead,
  onPattern,
  onVolume,
  onMute,
}: {
  song: Song
  section: Section
  playhead: PlayheadState
  onPattern: (pattern: BassPatternId) => void
  onVolume: (volume: number) => void
  onMute: () => void
}) {
  const bar = playhead.playing && playhead.sectionId === section.id ? playhead.barIndex : song.selectedBar
  const slot = section.chords[bar] ?? section.chords[0]
  const nextSlot = section.chords[(bar + 1) % section.chords.length] ?? slot
  const preview = bassPreview(
    section.bassPattern,
    resolveChord(slot, song.key, song.scale),
    resolveChord(nextSlot, song.key, song.scale),
  )
  const live = playhead.playing && playhead.sectionId === section.id

  return (
    <section className="panel bass-panel">
      <div className="panel-head">
        <h2>Bass</h2>
        <div className="mix">
          <button className={`chip mute ${song.mixer.bass.mute ? 'on' : ''}`} onClick={onMute}>
            {song.mixer.bass.mute ? 'Muted' : 'Mute'}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={song.mixer.bass.volume}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="Bass volume"
          />
        </div>
      </div>
      <div className="pattern-row">
        {(
          [
            ['long', 'Long Notes'],
            ['pulse', 'Short Pulse'],
            ['movement', 'Chord Movement'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`chip ${section.bassPattern === id ? 'active' : ''}`}
            onClick={() => onPattern(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="bass-preview" style={{ marginTop: 12 }}>
        {preview.map((note, step) => (
          <span
            key={step}
            className={`${note ? 'on' : ''} ${live && playhead.step === step ? 'now' : ''}`}
          >
            {note ? note.replace(/\d/, '') : ''}
          </span>
        ))}
      </div>
    </section>
  )
}

export function DrumTrackPanel({
  song,
  section,
  playhead,
  customGrooves,
  onToggle,
  onLoad,
  onClear,
  onRandom,
  onSave,
  onKit,
  onAuditionLane,
  onVolume,
  onMute,
}: {
  song: Song
  section: Section
  playhead: PlayheadState
  customGrooves: GroovePreset[]
  onToggle: (lane: DrumLaneId, step: number) => void
  onLoad: (pattern: DrumPattern) => void
  onClear: () => void
  onRandom: () => void
  onSave: () => void
  onKit: (kit: DrumKitId) => void
  onAuditionLane: (lane: DrumLaneId) => void
  onVolume: (volume: number) => void
  onMute: () => void
}) {
  const live = playhead.playing && playhead.sectionId === section.id
  const grooves = [...FACTORY_GROOVES, ...customGrooves]

  return (
    <section className="panel drums-panel">
      <div className="panel-head">
        <h2>Drums</h2>
        <div className="mix">
          <button className={`chip mute ${song.mixer.drums.mute ? 'on' : ''}`} onClick={onMute}>
            {song.mixer.drums.mute ? 'Muted' : 'Mute'}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={song.mixer.drums.volume}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="Drum volume"
          />
        </div>
      </div>
      <div className="preset-row">
        {grooves.map((groove) => (
          <button key={groove.id} className="chip" onClick={() => onLoad(groove.pattern)}>
            {groove.name}
          </button>
        ))}
      </div>
      <div className="tool-row" style={{ marginTop: 8 }}>
        <button className="chip" onClick={onClear}>
          Clear
        </button>
        <button className="chip" onClick={onRandom}>
          Randomize
        </button>
        <button className="chip" onClick={onSave}>
          Save Groove
        </button>
      </div>
      <div className="kit-row" style={{ marginTop: 10 }}>
        <span className="kit-label">Drum Kit</span>
        <div className="pattern-row">
          {DRUM_KITS.map((kit) => (
            <button
              key={kit.id}
              className={`chip ${section.drumKit === kit.id ? 'active' : ''}`}
              onClick={() => onKit(kit.id)}
            >
              {kit.label}
            </button>
          ))}
        </div>
      </div>
      <div className="track-grid" style={{ marginTop: 12 }}>
        {DRUM_LANES.map((lane) => (
          <DrumLane
            key={lane.id}
            label={lane.label}
            steps={section.drums[lane.id]}
            liveStep={live ? playhead.step : -1}
            onToggle={(step) => onToggle(lane.id, step)}
            onAudition={() => onAuditionLane(lane.id)}
          />
        ))}
      </div>
      <p className="hint">Tap a lane name to preview the selected kit.</p>
    </section>
  )
}

function DrumLane({
  label,
  steps,
  liveStep,
  onToggle,
  onAudition,
}: {
  label: string
  steps: boolean[]
  liveStep: number
  onToggle: (step: number) => void
  onAudition: () => void
}) {
  return (
    <div className="drum-lane">
      <button className="lane-label" onClick={onAudition} aria-label={`Preview ${label}`}>
        {label}
      </button>
      <div className="lane-steps">
        {steps.map((on, step) => (
          <button
            key={step}
            className={`step ${on ? 'on' : ''} ${step % 4 === 0 ? 'beat' : ''} ${liveStep === step ? 'now' : ''}`}
            onClick={() => onToggle(step)}
            aria-label={`${label} step ${step + 1}`}
          />
        ))}
      </div>
    </div>
  )
}

export function ArrangePanel({
  song,
  onSelect,
  onRename,
  onBars,
  onDuplicate,
  onMove,
  onDelete,
  onAdd,
}: {
  song: Song
  onSelect: (id: string) => void
  onRename: (id: string, name: string) => void
  onBars: (id: string, bars: 2 | 4 | 8) => void
  onDuplicate: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
  onDelete: (id: string) => void
  onAdd: () => void
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Arrange</h2>
        <button className="chip" onClick={onAdd}>
          + Add Section
        </button>
      </div>
      <div className="arrange-list">
        {song.sections.map((section, index) => (
          <div
            key={section.id}
            className={`arrange-card ${song.activeSectionId === section.id ? 'active' : ''}`}
          >
            <input
              value={section.name}
              onChange={(event) => onRename(section.id, event.target.value)}
              onFocus={() => onSelect(section.id)}
              aria-label="Section name"
            />
            <div className="tool-row">
              {([2, 4, 8] as const).map((bars) => (
                <button
                  key={bars}
                  className={`chip ${section.bars === bars ? 'active' : ''}`}
                  onClick={() => onBars(section.id, bars)}
                >
                  {bars} bars
                </button>
              ))}
            </div>
            <div className="tool-row">
              <button className="chip" onClick={() => onSelect(section.id)}>
                Edit
              </button>
              <button className="chip" onClick={() => onDuplicate(section.id)}>
                Duplicate
              </button>
              <button className="chip" onClick={() => onMove(section.id, -1)} disabled={index === 0}>
                Up
              </button>
              <button
                className="chip"
                onClick={() => onMove(section.id, 1)}
                disabled={index === song.sections.length - 1}
              >
                Down
              </button>
              <button
                className="chip"
                onClick={() => onDelete(section.id)}
                disabled={song.sections.length === 1}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function SketchMenu({
  songs,
  currentId,
  cloudEnabled,
  unsyncedCount,
  onLoad,
  onNew,
  onDuplicate,
  onRename,
  onDelete,
  onSyncLocal,
  onClose,
}: {
  songs: Song[]
  currentId: string
  cloudEnabled?: boolean
  unsyncedCount?: number
  onLoad: (id: string) => void
  onNew: () => void
  onDuplicate: () => void
  onRename: () => void
  onDelete: () => void
  onSyncLocal?: () => void
  onClose: () => void
}) {
  return (
    <div className="menu" role="dialog" aria-label="Saved sketches">
      <div className="panel-head">
        <h3>{cloudEnabled ? 'Cloud projects' : 'Sketches'}</h3>
        <button className="chip" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="tool-row">
        <button className="chip" onClick={onNew}>
          New Sketch
        </button>
        <button className="chip" onClick={onDuplicate}>
          Duplicate
        </button>
        <button className="chip" onClick={onRename}>
          Rename
        </button>
        <button className="chip" onClick={onDelete}>
          Delete
        </button>
      </div>
      {cloudEnabled && unsyncedCount ? (
        <button className="chip sync-local" onClick={onSyncLocal}>
          Sync local sketches to cloud ({unsyncedCount})
        </button>
      ) : null}
      <div className="menu-list">
        {songs.map((song) => (
          <button
            key={song.id}
            className={`menu-item ${song.id === currentId ? 'active' : ''}`}
            onClick={() => onLoad(song.id)}
          >
            <strong>{song.title}</strong>
            <div className="hint">
              {displayRoot(song.key, song.scale)} {song.scale} · {song.bpm} BPM
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

export function DesktopArrangeBar({
  section,
  canDelete,
  onRename,
  onBars,
  onDuplicate,
  onMove,
  onDelete,
}: {
  section: Section
  canDelete: boolean
  onRename: (name: string) => void
  onBars: (bars: 2 | 4 | 8) => void
  onDuplicate: () => void
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
}) {
  return (
    <div className="panel desktop-only" style={{ margin: '0 14px 12px', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <input
        value={section.name}
        onChange={(event) => onRename(event.target.value)}
        aria-label="Active section name"
        style={{
          border: '1px solid var(--line)',
          background: 'var(--bg-inset)',
          borderRadius: 10,
          padding: '8px 10px',
          minWidth: 140,
        }}
      />
      {([2, 4, 8] as const).map((bars) => (
        <button
          key={bars}
          className={`chip ${section.bars === bars ? 'active' : ''}`}
          onClick={() => onBars(bars)}
        >
          {bars} bars
        </button>
      ))}
      <button className="chip" onClick={onDuplicate}>
        Duplicate
      </button>
      <button className="chip" onClick={() => onMove(-1)}>
        ←
      </button>
      <button className="chip" onClick={() => onMove(1)}>
        →
      </button>
      <button className="chip" onClick={onDelete} disabled={!canDelete}>
        Delete
      </button>
    </div>
  )
}
