import type { Song } from './song.ts'

/**
 * Where the loaded song comes from. This is about persistence only; whether it is
 * playing or paused is the playback engine's business.
 * - `local`: loaded from a file on this device and not (yet) in the library.
 * - `library`: stored in the user's library under `songId`.
 */
export type ActiveSongSource = { type: 'local' } | { type: 'library'; songId: string }

export interface ActiveSong {
  song: Song
  source: ActiveSongSource
}

export function librarySongId(active: ActiveSong | null): string | null {
  return active?.source.type === 'library' ? active.source.songId : null
}
