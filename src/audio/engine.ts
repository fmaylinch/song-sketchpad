import * as Tone from 'tone'
import { bassRootMidi, midiToNoteName, resolveChord, voiceChord } from '../theory'
import {
  DEFAULT_DRUM_KIT,
  type ChordPatternId,
  type ChordSoundId,
  type DrumKitId,
  type DrumLaneId,
  type PlayheadState,
  type ResolvedChord,
  type Section,
  type Song,
} from '../types'

const KIT_URLS: Record<DrumKitId, Record<DrumLaneId, string>> = {
  poprock: {
    kick: '/samples/poprock/kick.wav',
    snare: '/samples/poprock/snare.wav',
    hat: '/samples/poprock/hat.wav',
    perc: '/samples/poprock/perc.wav',
  },
  '909': {
    kick: '/samples/909/kick.wav',
    snare: '/samples/909/snare.wav',
    hat: '/samples/909/hat.wav',
    perc: '/samples/909/perc.wav',
  },
}

const KIT_GAIN: Record<DrumKitId, Record<DrumLaneId, number>> = {
  poprock: { kick: 0.96, snare: 0.9, hat: 0.52, perc: 0.58 },
  '909': { kick: 0.98, snare: 0.88, hat: 0.5, perc: 0.78 },
}

type KitPlayers = Record<DrumKitId, Record<DrumLaneId, Tone.Player>>

export interface EngineBindings {
  getSong: () => Song
  onPlayhead: (playhead: PlayheadState) => void
}

function dbFromVolume(volume: number, mute: boolean): number {
  if (mute || volume <= 0.001) return -Infinity
  return Tone.gainToDb(volume)
}

function swingOffset(step: number, swing: number): number {
  if (step % 2 === 0 || swing <= 0) return 0
  return swing * 0.5 * Tone.Time('16n').toSeconds()
}

export class SketchEngine {
  private ready = false
  private unlocking: Promise<void> | null = null
  private bindings: EngineBindings | null = null
  private repeatId: number | null = null
  private stepCounter = 0
  private playing = false
  private generation = 0

  private limiter: Tone.Limiter | null = null
  private master: Tone.Gain | null = null
  private reverb: Tone.Reverb | null = null
  private chordBus: Tone.Volume | null = null
  private bassBus: Tone.Volume | null = null
  private drumBus: Tone.Volume | null = null
  private chordFilter: Tone.Filter | null = null
  private padFilter: Tone.Filter | null = null
  private chorus: Tone.Chorus | null = null
  private pluck: Tone.PolySynth | null = null
  private pad: Tone.PolySynth | null = null
  private bass: Tone.MonoSynth | null = null
  private kick: Tone.MembraneSynth | null = null
  private snareTone: Tone.MembraneSynth | null = null
  private snareNoise: Tone.NoiseSynth | null = null
  private hat: Tone.NoiseSynth | null = null
  private openHat: Tone.NoiseSynth | null = null
  private perc: Tone.MembraneSynth | null = null
  private hatFilter: Tone.Filter | null = null
  private openHatFilter: Tone.Filter | null = null
  private snareFilter: Tone.Filter | null = null
  private drumOut: Tone.Compressor | null = null
  private kitPlayers: KitPlayers | null = null
  private kitsLoading: Promise<void> | null = null
  private lastPlayerStart = new WeakMap<Tone.Player, number>()

  bind(bindings: EngineBindings): void {
    this.bindings = bindings
  }

  isPlaying(): boolean {
    return this.playing
  }

  async unlock(): Promise<void> {
    if (this.ready) {
      if (Tone.getContext().state !== 'running') await Tone.start()
      return
    }
    if (this.unlocking) {
      await this.unlocking
      return
    }
    this.unlocking = this.build()
    await this.unlocking
  }

  private async build(): Promise<void> {
    await Tone.start()
    Tone.getContext().lookAhead = 0.08

    this.limiter = new Tone.Limiter(-1.2).toDestination()
    this.master = new Tone.Gain(0.88).connect(this.limiter)
    this.reverb = new Tone.Reverb({ decay: 2.6, preDelay: 0.02, wet: 0.16 })
    this.reverb.connect(this.master)
    await this.reverb.ready

    this.chordFilter = new Tone.Filter({ frequency: 2600, type: 'lowpass', rolloff: -12 })
    this.chordBus = new Tone.Volume(-7)
    this.chordFilter.connect(this.chordBus)
    this.chordBus.connect(this.reverb)
    this.chordBus.connect(this.master)

    this.chorus = new Tone.Chorus({ frequency: 0.8, delayTime: 3.2, depth: 0.35, wet: 0.28 })
    this.chorus.start()
    this.padFilter = new Tone.Filter({ frequency: 1800, type: 'lowpass', rolloff: -24 })
    this.chorus.connect(this.padFilter)
    this.padFilter.connect(this.chordFilter)

    this.pluck = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 2.4,
      modulationIndex: 2.8,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.006, decay: 0.55, sustain: 0.18, release: 0.7 },
      modulation: { type: 'triangle' },
      modulationEnvelope: { attack: 0.004, decay: 0.28, sustain: 0.05, release: 0.3 },
    })
    this.pluck.maxPolyphony = 16
    this.pluck.connect(this.chordFilter)

    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 3, spread: 16 },
      envelope: { attack: 0.28, decay: 0.5, sustain: 0.72, release: 1.5 },
    })
    this.pad.maxPolyphony = 16
    this.pad.connect(this.chorus)

    this.bassBus = new Tone.Volume(-6)
    const bassFilter = new Tone.Filter({ frequency: 720, type: 'lowpass', rolloff: -24 })
    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'sawtooth' },
      filter: { Q: 1.6, type: 'lowpass', rolloff: -24 },
      envelope: { attack: 0.012, decay: 0.18, sustain: 0.62, release: 0.22 },
      filterEnvelope: {
        attack: 0.01,
        decay: 0.16,
        sustain: 0.28,
        release: 0.2,
        baseFrequency: 90,
        octaves: 2.4,
      },
    })
    this.bass.connect(bassFilter)
    bassFilter.connect(this.bassBus)
    this.bassBus.connect(this.master)

    this.drumBus = new Tone.Volume(-4)
    this.drumBus.connect(this.master)
    const drumComp = new Tone.Compressor({ threshold: -18, ratio: 3.2, attack: 0.003, release: 0.12 })
    drumComp.connect(this.drumBus)
    this.drumOut = drumComp
    this.loadKits()

    this.kick = new Tone.MembraneSynth({
      pitchDecay: 0.045,
      octaves: 7,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.38, sustain: 0.01, release: 0.28 },
    }).connect(drumComp)

    this.snareFilter = new Tone.Filter({ frequency: 1800, type: 'highpass' })
    this.snareFilter.connect(drumComp)
    this.snareNoise = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.16, sustain: 0, release: 0.08 },
    }).connect(this.snareFilter)
    this.snareTone = new Tone.MembraneSynth({
      pitchDecay: 0.018,
      octaves: 2.4,
      envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.08 },
    }).connect(drumComp)

    this.hatFilter = new Tone.Filter({ frequency: 7800, type: 'highpass' })
    this.hatFilter.connect(drumComp)
    this.hat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.02 },
    }).connect(this.hatFilter)

    this.openHatFilter = new Tone.Filter({ frequency: 6200, type: 'bandpass', Q: 0.8 })
    this.openHatFilter.connect(drumComp)
    this.openHat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.12 },
    }).connect(this.openHatFilter)

    this.perc = new Tone.MembraneSynth({
      pitchDecay: 0.012,
      octaves: 1.6,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.05 },
    }).connect(drumComp)

    this.ready = true
    this.applyMixer(this.bindings?.getSong().mixer)
  }

  applyMixer(mixer: Song['mixer'] | undefined): void {
    if (!mixer || !this.chordBus || !this.bassBus || !this.drumBus) return
    this.chordBus.volume.value = dbFromVolume(mixer.chords.volume, mixer.chords.mute)
    this.bassBus.volume.value = dbFromVolume(mixer.bass.volume, mixer.bass.mute)
    this.drumBus.volume.value = dbFromVolume(mixer.drums.volume, mixer.drums.mute)
  }

  setBpm(bpm: number): void {
    Tone.getTransport().bpm.value = bpm
  }

  async auditionChord(song: Song, section: Section, slotDegreeChord: ResolvedChord): Promise<void> {
    await this.unlock()
    this.applyMixer(song.mixer)
    const notes = voiceChord(slotDegreeChord, section.chordSound === 'pad').map(midiToNoteName)
    const synth = section.chordSound === 'pad' ? this.pad : this.pluck
    synth?.triggerAttackRelease(notes, section.chordSound === 'pad' ? 1.1 : 0.7, undefined, 0.7)
  }

  async auditionDrum(song: Song, section: Section, lane: DrumLaneId): Promise<void> {
    await this.unlock()
    this.applyMixer(song.mixer)
    if (this.kitsLoading) {
      await Promise.race([
        this.kitsLoading,
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, 700)
        }),
      ])
    }
    const time = Tone.now() + 0.02
    this.playDrumLane(section.drumKit ?? DEFAULT_DRUM_KIT, lane, time, 0, true)
  }

  async play(): Promise<void> {
    await this.unlock()
    const song = this.bindings?.getSong()
    if (!song) return
    this.applyMixer(song.mixer)
    this.setBpm(song.bpm)
    this.stopTransportOnly()
    this.stepCounter = 0
    this.playing = true
    this.generation += 1
    const transport = Tone.getTransport()
    transport.position = 0
    this.repeatId = transport.scheduleRepeat((time) => this.tick(time), '16n')
    transport.start()
  }

  stop(): void {
    this.playing = false
    this.generation += 1
    this.stopTransportOnly()
    Tone.getDraw().cancel(0)
    this.releaseAll()
    this.bindings?.onPlayhead({
      playing: false,
      sectionId: this.bindings.getSong().activeSectionId,
      barIndex: 0,
      step: 0,
    })
  }

  private stopTransportOnly(): void {
    const transport = Tone.getTransport()
    if (this.repeatId !== null) {
      transport.clear(this.repeatId)
      this.repeatId = null
    }
    transport.stop()
    transport.position = 0
    transport.cancel()
  }

  private releaseAll(): void {
    this.pluck?.releaseAll()
    this.pad?.releaseAll()
    this.bass?.triggerRelease()
  }

  private tick(time: number): void {
    const song = this.bindings?.getSong()
    if (!song || !this.playing) return

    const position = this.resolvePosition(song, this.stepCounter)
    const section = song.sections.find((item) => item.id === position.sectionId) ?? song.sections[0]
    const t = time + swingOffset(position.step, section.drums.swing)

    this.triggerDrums(section, position.step, t, song)
    this.triggerHarmony(song, section, position.barIndex, position.step, t)

    const playhead: PlayheadState = {
      playing: true,
      sectionId: section.id,
      barIndex: position.barIndex,
      step: position.step,
    }
    const generation = this.generation
    Tone.getDraw().schedule(() => {
      if (!this.playing || this.generation !== generation) return
      this.bindings?.onPlayhead(playhead)
    }, time)

    this.stepCounter += 1
  }

  private resolvePosition(song: Song, counter: number): { sectionId: string; barIndex: number; step: number } {
    if (song.playbackMode === 'loop') {
      const section = song.sections.find((item) => item.id === song.activeSectionId) ?? song.sections[0]
      const total = section.bars * 16
      const local = counter % total
      return {
        sectionId: section.id,
        barIndex: Math.floor(local / 16),
        step: local % 16,
      }
    }

    const lengths = song.sections.map((section) => section.bars * 16)
    const total = lengths.reduce((sum, value) => sum + value, 0) || 16
    let cursor = counter % total
    for (let i = 0; i < song.sections.length; i++) {
      if (cursor < lengths[i]) {
        return {
          sectionId: song.sections[i].id,
          barIndex: Math.floor(cursor / 16),
          step: cursor % 16,
        }
      }
      cursor -= lengths[i]
    }
    return { sectionId: song.sections[0].id, barIndex: 0, step: 0 }
  }

  private loadKits(): void {
    if (this.kitsLoading || this.kitPlayers || !this.drumOut) return
    const destination = this.drumOut
    this.kitsLoading = (async () => {
      try {
        const players = {
          poprock: this.createKitPlayers('poprock', destination),
          '909': this.createKitPlayers('909', destination),
        }
        this.kitPlayers = players
        await Tone.loaded()
      } catch {
        this.kitPlayers = null
      }
    })()
  }

  private createKitPlayers(
    kit: DrumKitId,
    destination: Tone.Compressor,
  ): Record<DrumLaneId, Tone.Player> {
    const urls = KIT_URLS[kit]
    const make = (lane: DrumLaneId) =>
      new Tone.Player({
        url: urls[lane],
        fadeOut: 0.012,
        onerror: () => undefined,
      }).connect(destination)
    return {
      kick: make('kick'),
      snare: make('snare'),
      hat: make('hat'),
      perc: make('perc'),
    }
  }

  private triggerDrums(section: Section, step: number, time: number, song: Song): void {
    if (song.mixer.drums.mute) return
    const drums = section.drums
    const kit = section.drumKit ?? DEFAULT_DRUM_KIT
    if (drums.kick[step]) this.playDrumLane(kit, 'kick', time, step)
    if (drums.snare[step]) this.playDrumLane(kit, 'snare', time, step)
    if (drums.hat[step]) this.playDrumLane(kit, 'hat', time, step)
    if (drums.perc[step]) this.playDrumLane(kit, 'perc', time, step)
  }

  private playDrumLane(
    kit: DrumKitId,
    lane: DrumLaneId,
    time: number,
    step: number,
    audition = false,
  ): void {
    const player = this.kitPlayers?.[kit]?.[lane]
    if (player?.loaded) {
      const accent = lane === 'hat' && !audition && step % 4 !== 0 ? 0.72 : 1
      const gain = KIT_GAIN[kit][lane] * accent
      this.startPlayer(player, time, gain)
      return
    }
    this.playFallbackLane(lane, time, step, audition)
  }

  private startPlayer(player: Tone.Player, time: number, gain: number): void {
    const previous = this.lastPlayerStart.get(player) ?? -Infinity
    const startAt = time <= previous ? previous + 0.001 : time
    try {
      player.volume.setValueAtTime(Tone.gainToDb(Math.max(gain, 0.0001)), startAt)
      player.start(startAt)
      this.lastPlayerStart.set(player, startAt)
    } catch {
      // Keep the transport alive if a retrigger lands on an already-scheduled start.
    }
  }

  private playFallbackLane(lane: DrumLaneId, time: number, step: number, audition: boolean): void {
    try {
      if (lane === 'kick') this.kick?.triggerAttackRelease('C1', '8n', time, 0.95)
      if (lane === 'snare') {
        this.snareTone?.triggerAttackRelease('G3', '16n', time, 0.55)
        this.snareNoise?.triggerAttackRelease('16n', time, 0.7)
      }
      if (lane === 'hat') {
        const velocity = audition || step % 4 === 0 ? 0.42 : 0.28
        this.hat?.triggerAttackRelease('32n', time, velocity)
      }
      if (lane === 'perc') {
        this.openHat?.triggerAttackRelease('8n', time, 0.32)
        this.perc?.triggerAttackRelease('A4', '32n', time, 0.4)
      }
    } catch {
      // Fallback voices can reject a retrigger that lands on the same audio time.
    }
  }

  private triggerHarmony(
    song: Song,
    section: Section,
    barIndex: number,
    step: number,
    time: number,
  ): void {
    const slot = section.chords[barIndex] ?? section.chords[0]
    const nextSlot = section.chords[(barIndex + 1) % section.chords.length] ?? slot
    const chord = resolveChord(slot, song.key, song.scale)
    const next = resolveChord(nextSlot, song.key, song.scale)
    const barSeconds = Tone.Time('1m').toSeconds()

    if (!song.mixer.chords.mute) {
      this.triggerChordPattern(section.chordPattern, section.chordSound, chord, step, time, barSeconds)
    }
    if (!song.mixer.bass.mute) {
      this.triggerBassPattern(section.bassPattern, chord, next, step, time, barSeconds)
    }
  }

  private triggerChordPattern(
    pattern: ChordPatternId,
    sound: ChordSoundId,
    chord: ResolvedChord,
    step: number,
    time: number,
    barSeconds: number,
  ): void {
    const synth = sound === 'pad' ? this.pad : this.pluck
    if (!synth) return
    const notes = voiceChord(chord, sound === 'pad').map(midiToNoteName)

    if (pattern === 'sustained') {
      if (step !== 0) return
      if (sound === 'pad') this.pad?.releaseAll(time)
      else this.pluck?.releaseAll(time)
      synth.triggerAttackRelease(notes, Math.max(0.2, barSeconds * 0.96), time, 0.62)
      return
    }

    if (pattern === 'arpeggio') {
      if (step % 2 !== 0) return
      const tones = voiceChord(chord)
      const cycle = [...tones, tones[2] + 12, tones[1] + 12, tones[2], tones[1]]
      const note = midiToNoteName(cycle[(step / 2) % cycle.length])
      synth.triggerAttackRelease(note, sound === 'pad' ? '8n' : '16n', time, 0.58)
      return
    }

    const gated = [0, 3, 6, 8, 11, 14]
    if (!gated.includes(step)) return
    synth.triggerAttackRelease(notes, sound === 'pad' ? '16n' : '32n', time, 0.66)
  }

  private triggerBassPattern(
    pattern: Section['bassPattern'],
    chord: ResolvedChord,
    next: ResolvedChord,
    step: number,
    time: number,
    barSeconds: number,
  ): void {
    if (!this.bass) return
    const root = bassRootMidi(chord)
    const fifth = root + (chord.quality === 'dim' ? 6 : 7)
    const octave = root + 12

    if (pattern === 'long') {
      if (step !== 0) return
      this.bass.triggerAttackRelease(midiToNoteName(root), Math.max(0.2, barSeconds * 0.94), time, 0.86)
      return
    }

    if (pattern === 'pulse') {
      if (step % 2 !== 0) return
      const accent = step === 0 || step === 8 ? 0.9 : 0.68
      this.bass.triggerAttackRelease(midiToNoteName(root), '16n', time, accent)
      return
    }

    if (step === 0) this.bass.triggerAttackRelease(midiToNoteName(root), '8n', time, 0.9)
    if (step === 4) this.bass.triggerAttackRelease(midiToNoteName(fifth), '8n', time, 0.74)
    if (step === 8) this.bass.triggerAttackRelease(midiToNoteName(octave), '8n', time, 0.8)
    if (step === 12) {
      const nextRoot = bassRootMidi(next)
      const approach = nextRoot === root ? fifth : nextRoot > root ? nextRoot - 1 : nextRoot + 1
      this.bass.triggerAttackRelease(midiToNoteName(approach), '8n', time, 0.7)
    }
  }
}

export const engine = new SketchEngine()
