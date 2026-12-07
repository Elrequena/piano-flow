import type { HandTracks } from '../models/song.ts'
import type { MidiNote } from '../models/midi-note.ts'

export type Hand = 'right' | 'left'

/** A track as read from the file: its position, name and notes. */
export interface TrackCandidate {
  index: number
  name: string
  notes: readonly MidiNote[]
}

/** Each phrase is a sequence of tokens; punctuation and spaces already count as separators. */
const HAND_PHRASES: Record<Hand, readonly (readonly string[])[]> = {
  right: [
    ['rh'],
    ['r'],
    ['r', 'h'],
    ['right'],
    ['right', 'hand'],
    ['mano', 'derecha'],
    ['md'],
    ['m', 'd'],
    ['main', 'droite'],
    ['rechte', 'hand'],
  ],
  left: [
    ['lh'],
    ['l'],
    ['l', 'h'],
    ['left'],
    ['left', 'hand'],
    ['mano', 'izquierda'],
    ['mi'],
    ['m', 'i'],
    ['main', 'gauche'],
    ['linke', 'hand'],
  ],
}

/** Lowercase, accents removed, every run of non-alphanumerics is a single separator. */
export function tokenizeTrackName(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function containsPhrase(tokens: readonly string[], phrase: readonly string[]): boolean {
  for (let start = 0; start + phrase.length <= tokens.length; start++) {
    if (phrase.every((word, offset) => tokens[start + offset] === word)) return true
  }
  return false
}

/** `'right'` / `'left'`, `null` when the name says nothing, `'conflict'` when it says both. */
export function classifyTrackName(name: string): Hand | null | 'conflict' {
  const tokens = tokenizeTrackName(name)
  const right = HAND_PHRASES.right.some((phrase) => containsPhrase(tokens, phrase))
  const left = HAND_PHRASES.left.some((phrase) => containsPhrase(tokens, phrase))
  if (right && left) return 'conflict'
  if (right) return 'right'
  if (left) return 'left'
  return null
}

const noteKey = (note: MidiNote): string =>
  `${note.pitch}:${Math.round(note.start * 1000)}:${Math.round(note.duration * 1000)}`

/** True when every note of `inner` also appears in `outer` (a copy of the same part). */
function isCopyOf(inner: ReadonlySet<string>, outer: ReadonlySet<string>): boolean {
  for (const key of inner) if (!outer.has(key)) return false
  return true
}

/**
 * Decides, from track names only, which tracks are the right and left hand.
 * Returns `null` unless both hands are present and the classification is unambiguous:
 * a track named for both hands, or a right and a left track that repeat each other's
 * notes, make the split unreliable. Copies of a part within one hand are grouped.
 * Channels, programs and pitch ranges are deliberately ignored: none is a convention.
 */
export function detectHands(tracks: readonly TrackCandidate[]): HandTracks | null {
  const labeled: { index: number; hand: Hand; keys: Set<string> }[] = []
  for (const track of tracks) {
    if (track.notes.length === 0) continue
    const hand = classifyTrackName(track.name)
    if (hand === 'conflict') return null
    if (hand) labeled.push({ index: track.index, hand, keys: new Set(track.notes.map(noteKey)) })
  }

  const right = labeled.filter((track) => track.hand === 'right')
  const left = labeled.filter((track) => track.hand === 'left')
  if (right.length === 0 || left.length === 0) return null

  // The same part repeated for one hand (e.g. a copy on another channel) is harmless: every
  // copy gets the same border. Notes shared by both hands cannot be attributed to either.
  for (const r of right) {
    for (const l of left) {
      if (isCopyOf(r.keys, l.keys) || isCopyOf(l.keys, r.keys)) return null
    }
  }
  return { right: right.map((t) => t.index), left: left.map((t) => t.index) }
}

/** Groups notes by track and runs the detection; tracks without a name are unlabeled. */
export function detectHandsFromNotes(
  notes: readonly MidiNote[],
  trackNames: Readonly<Record<number, string>>,
): HandTracks | null {
  const byTrack = new Map<number, MidiNote[]>()
  for (const note of notes) {
    const list = byTrack.get(note.track)
    if (list) list.push(note)
    else byTrack.set(note.track, [note])
  }
  const candidates = [...byTrack].map(([index, trackNotes]) => ({
    index,
    name: trackNames[index] ?? '',
    notes: trackNotes,
  }))
  return detectHands(candidates)
}

/** Track index -> hand, built once per song so the render loop does a single lookup. */
export function createHandLookup(hands: HandTracks | undefined): ReadonlyMap<number, Hand> | null {
  if (!hands) return null
  const lookup = new Map<number, Hand>()
  for (const track of hands.right) lookup.set(track, 'right')
  for (const track of hands.left) lookup.set(track, 'left')
  return lookup
}
