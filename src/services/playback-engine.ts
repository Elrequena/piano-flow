import { FALL_SPEED_STEP, MAX_FALL_SPEED, MIN_FALL_SPEED } from '../models/app-settings.ts'
import { clamp } from '../utils/math-utils.ts'

/** Returns a monotonic time in milliseconds. Injectable so tests can control it. */
export type Clock = () => number

export interface PlaybackState {
  playing: boolean
  position: number
  duration: number
  speed: number
}

type Listener = (state: PlaybackState) => void

/**
 * Virtual clock for the song. The musical position is the single source of truth:
 * while playing it is derived from an anchor (position + wall-clock time) and the
 * speed, so pausing, seeking and changing speed never accumulate drift.
 */
export class PlaybackEngine {
  private readonly clock: Clock
  /** Lowest reachable position: 0, or -leadIn when there is a lead-in. */
  private readonly start: number
  private readonly baseRate: number
  private readonly loopGap: number
  private readonly listeners = new Set<Listener>()
  private playing = false
  private duration = 0
  private speed = 1
  private loop = false
  private anchorPosition = 0
  private anchorTime = 0

  /**
   * `leadIn`: silent run-up in seconds before the song (position starts at -leadIn,
   * so the first notes are already falling when the user presses play).
   * `baseRate`: what 1.0× means in song seconds per real second; below 1 the whole
   * speed range is slower.
   * `loopGap`: silent seconds between the last note and the next lap when looping.
   */
  constructor(clock: Clock = () => performance.now(), leadIn = 0, baseRate = 1, loopGap = 0) {
    this.clock = clock
    this.loopGap = Math.max(0, loopGap)
    this.baseRate = baseRate
    this.start = leadIn > 0 ? -leadIn : 0
    this.anchorPosition = this.start
  }

  /** Length of one lap while looping (song + silent gap); 0 when not looping. */
  get loopPeriod(): number {
    return this.loop && this.duration > 0 ? this.duration + this.loopGap : 0
  }

  /** Furthest reachable position: the end of the song, or of the gap when looping. */
  private get end(): number {
    return this.loopPeriod || this.duration
  }

  /** Current position in seconds, clamped to [-leadIn, end]. */
  get position(): number {
    if (!this.playing) return this.anchorPosition
    const elapsed = ((this.clock() - this.anchorTime) / 1000) * this.speed * this.baseRate
    return clamp(this.anchorPosition + elapsed, this.start, this.end)
  }

  get state(): PlaybackState {
    return {
      playing: this.playing,
      position: this.position,
      duration: this.duration,
      speed: this.speed,
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Call once per frame: returns the position and stops playback at the end. */
  tick(): number {
    if (!this.playing) return this.anchorPosition
    const raw =
      this.anchorPosition + ((this.clock() - this.anchorTime) / 1000) * this.speed * this.baseRate
    if (raw < this.end) return raw
    if (!this.loop) {
      this.pause()
      return this.position
    }
    // Keep the overshoot so looping does not lose time at the seam.
    this.anchorPosition = raw % this.end
    this.anchorTime = this.clock()
    return this.anchorPosition
  }

  setLoop(loop: boolean): void {
    this.loop = loop
  }

  load(duration: number): void {
    this.playing = false
    this.duration = Math.max(0, duration)
    this.anchorPosition = this.start
    this.emit()
  }

  play(): void {
    if (this.playing || this.duration <= 0) return
    if (this.anchorPosition >= this.duration) this.anchorPosition = this.start
    this.anchorTime = this.clock()
    this.playing = true
    this.emit()
  }

  pause(): void {
    if (!this.playing) return
    this.anchorPosition = this.position
    this.playing = false
    this.emit()
  }

  toggle(): void {
    if (this.playing) this.pause()
    else this.play()
  }

  seek(position: number): void {
    this.anchorPosition = clamp(position, this.start, this.duration)
    this.anchorTime = this.clock()
    this.emit()
  }

  skip(deltaSeconds: number): void {
    this.seek(this.position + deltaSeconds)
  }

  restart(): void {
    this.seek(this.start)
  }

  setSpeed(speed: number): void {
    const next = Math.round(clamp(speed, MIN_FALL_SPEED, MAX_FALL_SPEED) * 100) / 100
    if (next === this.speed) return
    this.rebase()
    this.speed = next
    this.emit()
  }

  stepSpeed(direction: 1 | -1): void {
    this.setSpeed(this.speed + direction * FALL_SPEED_STEP)
  }

  /** Re-anchors so a speed change applies from "now" without moving the position. */
  private rebase(): void {
    this.anchorPosition = this.position
    this.anchorTime = this.clock()
  }

  private emit(): void {
    const state = this.state
    for (const listener of this.listeners) listener(state)
  }
}
