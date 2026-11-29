export interface MidiNote {
  /** MIDI note number (0-127). 60 = C4. */
  pitch: number
  /** Start time in seconds. */
  start: number
  /** Duration in seconds. */
  duration: number
  /** Normalized intensity (0-1). */
  velocity: number
  channel: number
  track: number
}
