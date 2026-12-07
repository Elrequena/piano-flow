import type { Song } from '../models/song.ts'

/** Id of the top-level folder; the only folder whose parentId is null. */
export const ROOT_FOLDER_ID = 'root'
export const MAX_NAME_LENGTH = 120

export interface LibraryFolder {
  id: string
  name: string
  parentId: string | null
  createdAt: Date
  updatedAt: Date
}

/** Song metadata only: the musical content is fetched on demand with openSong. */
export interface LibrarySongInfo {
  id: string
  name: string
  createdAt: Date
  updatedAt: Date
}

export type LibraryEntry =
  | { type: 'directory'; entryId: string; folder: LibraryFolder }
  | { type: 'song'; entryId: string; song: LibrarySongInfo }

export interface FolderContents {
  folder: LibraryFolder
  entries: LibraryEntry[]
}

export type LibraryErrorCode =
  | 'invalid-name'
  | 'too-large'
  | 'not-found'
  | 'not-empty'
  | 'invalid-move'
  | 'last-reference'
  | 'incompatible'
  | 'failed'

export class LibraryError extends Error {
  readonly code: LibraryErrorCode

  constructor(code: LibraryErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'LibraryError'
    this.code = code
  }
}

/** What to do with a folder's content when the folder is deleted. */
export type FolderDeleteMode = 'require-empty' | 'move-to-parent'

/**
 * Per-user song library organised as virtual folders. Songs live once; folders only
 * hold references to them, so a song can appear in several folders.
 */
export interface LibraryService {
  /** Idempotent: creates what is missing and never touches existing data. */
  ensureReady(): Promise<void>

  listFolder(folderId: string): Promise<FolderContents>
  /** Folders from the root down to (and including) the given one. */
  getPath(folderId: string): Promise<LibraryFolder[]>
  listAllFolders(): Promise<LibraryFolder[]>

  createFolder(parentId: string, name: string): Promise<LibraryFolder>
  renameFolder(folderId: string, name: string): Promise<void>
  moveFolder(folderId: string, newParentId: string): Promise<void>
  deleteFolder(folderId: string, mode: FolderDeleteMode): Promise<void>

  /** Stores a new song and its reference in the folder, atomically. */
  addSong(folderId: string, name: string, song: Song): Promise<string>
  openSong(songId: string): Promise<Song>
  renameSong(songId: string, name: string): Promise<void>
  /** The new content is validated before the stored one is replaced. */
  replaceSongContent(songId: string, song: Song): Promise<void>

  /** Folders that currently reference the song. */
  findSongFolders(songId: string): Promise<LibraryFolder[]>
  addSongReference(songId: string, folderId: string): Promise<void>
  /** Removes one reference; refuses to remove the last one (that would hide the song). */
  removeSongReference(songId: string, folderId: string): Promise<void>
  moveSong(songId: string, fromFolderId: string, toFolderId: string): Promise<void>
  /** Deletes the song and every reference to it. */
  deleteSong(songId: string): Promise<void>
}
