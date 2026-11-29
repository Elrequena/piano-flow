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
  private readonly listeners = new Set<Listener>()
  private playing = false
  private duration = 0
  private speed = 1
  private loop = false
  private anchorPosition = 0
  private anchorTime = 0

  constructor(clock: Clock = () => performance.now()) {
    this.clock = clock
  }

  /** Current position in seconds, clamped to [0, duration]. */
  get position(): number {
    if (!this.playing) return this.anchorPosition
    const elapsed = ((this.clock() - this.anchorTime) / 1000) * this.speed
    return clamp(this.anchorPosition + elapsed, 0, this.duration)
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
    const raw = this.anchorPosition + ((this.clock() - this.anchorTime) / 1000) * this.speed
    if (raw < this.duration) return raw
    if (!this.loop) {
      this.pause()
      return this.position
    }
    // Keep the overshoot so looping does not lose time at the seam.
    this.anchorPosition = raw % this.duration
    this.anchorTime = this.clock()
    return this.anchorPosition
  }

  setLoop(loop: boolean): void {
    this.loop = loop
  }

  load(duration: number): void {
    this.playing = false
    this.duration = Math.max(0, duration)
    this.anchorPosition = 0
    this.emit()
  }

  play(): void {
    if (this.playing || this.duration <= 0) return
    if (this.anchorPosition >= this.duration) this.anchorPosition = 0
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
    this.anchorPosition = clamp(position, 0, this.duration)
    this.anchorTime = this.clock()
    this.emit()
  }

  skip(deltaSeconds: number): void {
    this.seek(this.position + deltaSeconds)
  }

  restart(): void {
    this.seek(0)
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
