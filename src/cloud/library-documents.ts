import type { FieldValue, Timestamp } from 'firebase/firestore'

type Time = Timestamp | FieldValue

/** users/{userId}/apps/piano-flow/songs/{songId}: one song per document, loaded whole. */
export interface SongDocument {
  name: string
  /** The JSON v1 song. */
  content: Record<string, unknown>
  createdAt: Time
  updatedAt: Time
}

/** users/{userId}/apps/piano-flow/directories/{directoryId} */
export interface DirectoryDocument {
  name: string
  parentId: string | null
  createdAt: Time
  updatedAt: Time
}

/**
 * users/{userId}/apps/piano-flow/directories/{directoryId}/entries/{entryId}
 *
 * A reference to a song or sub-directory. `name` is denormalized from the target so a
 * folder is listed by reading its entries only.
 */
export type EntryDocument = SongEntryDocument | DirectoryEntryDocument

export interface SongEntryDocument {
  type: 'song'
  songId: string
  name: string
  createdAt: Time
}

export interface DirectoryEntryDocument {
  type: 'directory'
  directoryId: string
  name: string
  createdAt: Time
}
