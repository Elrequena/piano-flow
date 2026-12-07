import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import type { Song } from '../models/song.ts'
import type {
  DirectoryEntryDocument,
  SongDocument,
  SongEntryDocument,
} from './library-documents.ts'
import {
  assertContentFits,
  chunk,
  directoryEntryId,
  normalizeName,
  serializeSong,
  songEntryId,
} from '../library/library-rules.ts'
import { SongImportError } from '../models/song.ts'
import { parseSongJson } from '../services/json-parser.ts'
import {
  LibraryError,
  ROOT_FOLDER_ID,
  type FolderContents,
  type FolderDeleteMode,
  type LibraryEntry,
  type LibraryFolder,
  type LibraryService,
} from '../services/library-service.ts'

/**
 * Security rules may run at most 20 document lookups per batch, and each moved item
 * needs up to two, so bulk operations are split into small batches.
 */
const ITEMS_PER_BATCH = 8

const toDate = (value: unknown): Date => (value instanceof Timestamp ? value.toDate() : new Date())

function failure(message: string, cause: unknown): LibraryError {
  return cause instanceof LibraryError ? cause : new LibraryError('failed', message, { cause })
}

/**
 * Firestore implementation, scoped to one user:
 *
 * users/{userId}/apps/piano-flow/
 *   songs/{songId}                        name, content, createdAt, updatedAt
 *   directories/{id}                      name, parentId, createdAt, updatedAt
 *   directories/{id}/entries/{entryId}    type, songId | directoryId, name, createdAt
 *
 * Entries carry the target's name (denormalized) so listing a folder reads entries only;
 * renaming a song or folder updates its entries too. A song is read whole when opened.
 *
 * Entry ids are deterministic (`song_<id>`, `dir_<id>`) so a folder can never hold the
 * same reference twice and references can be checked without queries.
 */
export class FirestoreLibraryService implements LibraryService {
  private readonly db: Firestore
  private readonly userId: string
  private ready: Promise<void> | null = null

  constructor(db: Firestore, userId: string) {
    this.db = db
    this.userId = userId
  }

  // --- references -----------------------------------------------------------

  private appRef() {
    return doc(this.db, 'users', this.userId, 'apps', 'piano-flow')
  }
  private songRef(songId: string) {
    return doc(this.appRef(), 'songs', songId)
  }
  private folderRef(folderId: string) {
    return doc(this.appRef(), 'directories', folderId)
  }
  private entryRef(folderId: string, entryId: string) {
    return doc(this.folderRef(folderId), 'entries', entryId)
  }
  private songEntryRef(folderId: string, songId: string) {
    return this.entryRef(folderId, songEntryId(songId))
  }
  private folderEntryRef(parentId: string, folderId: string) {
    return this.entryRef(parentId, directoryEntryId(folderId))
  }

  // --- setup ----------------------------------------------------------------

  ensureReady(): Promise<void> {
    this.ready ??= this.initialize().catch((error: unknown) => {
      this.ready = null
      throw failure('No se pudo preparar tu biblioteca.', error)
    })
    return this.ready
  }

  private async initialize(): Promise<void> {
    // An empty merge creates the document if missing and leaves an existing one untouched.
    await setDoc(this.appRef(), {}, { merge: true })
    const rootRef = this.folderRef(ROOT_FOLDER_ID)
    await runTransaction(this.db, async (transaction) => {
      if ((await transaction.get(rootRef)).exists()) return
      transaction.set(rootRef, {
        name: 'Biblioteca',
        parentId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    })
  }

  // --- reading --------------------------------------------------------------

  private toFolder(snapshot: DocumentSnapshot<DocumentData>): LibraryFolder {
    const data = snapshot.data() ?? {}
    return {
      id: snapshot.id,
      name: String(data.name ?? ''),
      parentId: typeof data.parentId === 'string' ? data.parentId : null,
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
    }
  }

  private async getFolder(folderId: string): Promise<LibraryFolder> {
    const snapshot = await getDoc(this.folderRef(folderId))
    if (!snapshot.exists()) throw new LibraryError('not-found', 'La carpeta ya no existe.')
    return this.toFolder(snapshot)
  }

  /** Builds the list item from an entry alone: no read of the target document. */
  private toLibraryEntry(folderId: string, snapshot: QueryDocumentSnapshot): LibraryEntry | null {
    const data = snapshot.data()
    const name = String(data.name ?? '')
    const createdAt = toDate(data.createdAt)
    if (data.type === 'directory' && typeof data.directoryId === 'string') {
      return {
        type: 'directory',
        entryId: snapshot.id,
        folder: { id: data.directoryId, name, parentId: folderId, createdAt, updatedAt: createdAt },
      }
    }
    if (data.type === 'song' && typeof data.songId === 'string') {
      return {
        type: 'song',
        entryId: snapshot.id,
        song: { id: data.songId, name, createdAt, updatedAt: createdAt },
      }
    }
    // Unknown entry types are ignored so future types do not break this version.
    return null
  }

  /**
   * Entries written before the name was denormalized have none: read it once from the
   * target and store it on the entry (best effort), so later listings need no extra read.
   */
  private async withResolvedName(
    folderId: string,
    snapshot: QueryDocumentSnapshot,
  ): Promise<LibraryEntry | null> {
    const entry = this.toLibraryEntry(folderId, snapshot)
    if (!entry) return null
    const data = snapshot.data()
    if (typeof data.name === 'string' && data.name !== '') return entry
    const targetId = entry.type === 'song' ? entry.song.id : entry.folder.id
    const target = await getDoc(
      entry.type === 'song' ? this.songRef(targetId) : this.folderRef(targetId),
    )
    if (!target.exists()) return entry
    const name = String(target.data().name ?? '')
    await updateDoc(snapshot.ref, { name }).catch(() => undefined)
    if (entry.type === 'song') entry.song.name = name
    else entry.folder.name = name
    return entry
  }

  async listFolder(folderId: string): Promise<FolderContents> {
    try {
      const folder = await this.getFolder(folderId)
      const snapshots = await getDocs(collection(this.folderRef(folderId), 'entries'))
      const entries = (
        await Promise.all(
          snapshots.docs.map((snapshot) => this.withResolvedName(folderId, snapshot)),
        )
      ).filter((entry): entry is LibraryEntry => entry !== null)
      const label = (entry: LibraryEntry): string =>
        entry.type === 'directory' ? entry.folder.name : entry.song.name
      entries.sort(
        (a, b) =>
          Number(b.type === 'directory') - Number(a.type === 'directory') ||
          label(a).localeCompare(label(b), 'es', { sensitivity: 'base' }),
      )
      return { folder, entries }
    } catch (error) {
      throw failure('No se pudo leer la carpeta.', error)
    }
  }

  async getPath(folderId: string): Promise<LibraryFolder[]> {
    try {
      const path: LibraryFolder[] = []
      const seen = new Set<string>()
      let currentId: string | null = folderId
      while (currentId !== null && !seen.has(currentId)) {
        seen.add(currentId)
        const folder = await this.getFolder(currentId)
        path.unshift(folder)
        currentId = folder.parentId
      }
      return path
    } catch (error) {
      throw failure('No se pudo leer la ruta de la carpeta.', error)
    }
  }

  async listAllFolders(): Promise<LibraryFolder[]> {
    try {
      const snapshot = await getDocs(collection(this.appRef(), 'directories'))
      return snapshot.docs.map((item) => this.toFolder(item))
    } catch (error) {
      throw failure('No se pudieron leer las carpetas.', error)
    }
  }

  // --- folders --------------------------------------------------------------

  async createFolder(parentId: string, rawName: string): Promise<LibraryFolder> {
    const name = normalizeName(rawName)
    try {
      const ref = doc(collection(this.appRef(), 'directories'))
      await runTransaction(this.db, async (transaction) => {
        if (!(await transaction.get(this.folderRef(parentId))).exists()) {
          throw new LibraryError('not-found', 'La carpeta de destino ya no existe.')
        }
        transaction.set(ref, {
          name,
          parentId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        const entry: DirectoryEntryDocument = {
          type: 'directory',
          directoryId: ref.id,
          name,
          createdAt: serverTimestamp(),
        }
        transaction.set(this.folderEntryRef(parentId, ref.id), entry)
      })
      return this.getFolder(ref.id)
    } catch (error) {
      throw failure('No se pudo crear la carpeta.', error)
    }
  }

  async renameFolder(folderId: string, rawName: string): Promise<void> {
    if (folderId === ROOT_FOLDER_ID) {
      throw new LibraryError('invalid-move', 'La carpeta raíz no se puede renombrar.')
    }
    const name = normalizeName(rawName)
    try {
      const { parentId } = await this.getFolder(folderId)
      // The folder and its entry in the parent change together.
      const batch = writeBatch(this.db)
      batch.update(this.folderRef(folderId), { name, updatedAt: serverTimestamp() })
      if (parentId !== null) batch.update(this.folderEntryRef(parentId, folderId), { name })
      await batch.commit()
    } catch (error) {
      throw failure('No se pudo renombrar la carpeta.', error)
    }
  }

  async moveFolder(folderId: string, newParentId: string): Promise<void> {
    if (folderId === ROOT_FOLDER_ID) {
      throw new LibraryError('invalid-move', 'La carpeta raíz no se puede mover.')
    }
    if (folderId === newParentId) {
      throw new LibraryError('invalid-move', 'Una carpeta no puede estar dentro de sí misma.')
    }
    try {
      await runTransaction(this.db, async (transaction) => {
        const folderSnapshot = await transaction.get(this.folderRef(folderId))
        if (!folderSnapshot.exists())
          throw new LibraryError('not-found', 'La carpeta ya no existe.')
        const { parentId: oldParentId, name } = this.toFolder(folderSnapshot)
        if (oldParentId === newParentId) return

        // Walk up from the destination: reaching the moved folder means a cycle.
        let cursor: string | null = newParentId
        const seen = new Set<string>()
        while (cursor !== null) {
          if (cursor === folderId) {
            throw new LibraryError(
              'invalid-move',
              'No se puede mover una carpeta dentro de una de sus subcarpetas.',
            )
          }
          if (seen.has(cursor)) {
            throw new LibraryError('invalid-move', 'La jerarquía de carpetas es inválida.')
          }
          seen.add(cursor)
          const ancestor: DocumentSnapshot<DocumentData> = await transaction.get(
            this.folderRef(cursor),
          )
          if (!ancestor.exists()) {
            throw new LibraryError('not-found', 'La carpeta de destino ya no existe.')
          }
          cursor = this.toFolder(ancestor).parentId
        }

        transaction.update(this.folderRef(folderId), {
          parentId: newParentId,
          updatedAt: serverTimestamp(),
        })
        if (oldParentId !== null) transaction.delete(this.folderEntryRef(oldParentId, folderId))
        const entry: DirectoryEntryDocument = {
          type: 'directory',
          directoryId: folderId,
          name,
          createdAt: serverTimestamp(),
        }
        transaction.set(this.folderEntryRef(newParentId, folderId), entry)
      })
    } catch (error) {
      throw failure('No se pudo mover la carpeta.', error)
    }
  }

  async deleteFolder(folderId: string, mode: FolderDeleteMode): Promise<void> {
    if (folderId === ROOT_FOLDER_ID) {
      throw new LibraryError('invalid-move', 'La carpeta raíz no se puede eliminar.')
    }
    try {
      const folder = await this.getFolder(folderId)
      const entries = await getDocs(collection(this.folderRef(folderId), 'entries'))
      if (entries.size > 0 && mode === 'require-empty') {
        throw new LibraryError('not-empty', 'La carpeta no está vacía.')
      }
      const parentId = folder.parentId
      if (parentId === null) throw new LibraryError('invalid-move', 'Carpeta inválida.')

      // Move the content up first. If this stops half-way nothing is lost: every item
      // is either still here or already in the parent folder.
      for (const group of chunk(entries.docs, ITEMS_PER_BATCH)) {
        const batch = writeBatch(this.db)
        for (const entry of group) {
          const data = entry.data()
          if (data.type === 'directory' && typeof data.directoryId === 'string') {
            batch.update(this.folderRef(data.directoryId), {
              parentId,
              updatedAt: serverTimestamp(),
            })
            batch.set(this.folderEntryRef(parentId, data.directoryId), data)
          } else if (data.type === 'song' && typeof data.songId === 'string') {
            batch.set(this.songEntryRef(parentId, data.songId), data)
          } else {
            throw new LibraryError('failed', 'La carpeta contiene elementos desconocidos.')
          }
          batch.delete(entry.ref)
        }
        await batch.commit()
      }

      const finalBatch = writeBatch(this.db)
      finalBatch.delete(this.folderEntryRef(parentId, folderId))
      finalBatch.delete(this.folderRef(folderId))
      await finalBatch.commit()
    } catch (error) {
      throw failure('No se pudo eliminar la carpeta.', error)
    }
  }

  // --- songs ----------------------------------------------------------------

  async addSong(folderId: string, rawName: string, song: Song): Promise<string> {
    const name = normalizeName(rawName)
    const content = serializeSong(song)
    assertContentFits(content)
    try {
      const ref = doc(collection(this.appRef(), 'songs'))
      await runTransaction(this.db, async (transaction) => {
        if (!(await transaction.get(this.folderRef(folderId))).exists()) {
          throw new LibraryError('not-found', 'La carpeta de destino ya no existe.')
        }
        // One atomic commit: no song without reference, no reference without song.
        const document: SongDocument = {
          name,
          content,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
        const entry: SongEntryDocument = {
          type: 'song',
          songId: ref.id,
          name,
          createdAt: serverTimestamp(),
        }
        transaction.set(ref, document)
        transaction.set(this.songEntryRef(folderId, ref.id), entry)
      })
      return ref.id
    } catch (error) {
      throw failure('No se pudo guardar la canción.', error)
    }
  }

  async openSong(songId: string): Promise<Song> {
    try {
      const snapshot = await getDoc(this.songRef(songId))
      if (!snapshot.exists()) {
        throw new LibraryError('not-found', 'La canción ya no existe en tu biblioteca.')
      }
      const data = snapshot.data()
      try {
        return parseSongJson(JSON.stringify(data.content), String(data.name ?? ''))
      } catch (cause) {
        if (cause instanceof SongImportError) {
          throw new LibraryError(
            'incompatible',
            `La canción guardada no es compatible: ${cause.message}`,
            {
              cause,
            },
          )
        }
        throw cause
      }
    } catch (error) {
      throw failure('No se pudo abrir la canción.', error)
    }
  }

  async renameSong(songId: string, rawName: string): Promise<void> {
    const name = normalizeName(rawName)
    try {
      await this.assertExists(this.songRef(songId), 'La canción ya no existe en tu biblioteca.')
      const folders = await this.findSongFolders(songId)
      // The song record goes first: it is the source of truth, and the entries (the
      // denormalized copies) follow in small batches. Retrying completes an interrupted rename.
      const groups = chunk(folders, ITEMS_PER_BATCH)
      const first = writeBatch(this.db)
      first.update(this.songRef(songId), { name, updatedAt: serverTimestamp() })
      for (const folder of groups[0] ?? [])
        first.update(this.songEntryRef(folder.id, songId), { name })
      await first.commit()
      for (const group of groups.slice(1)) {
        const batch = writeBatch(this.db)
        for (const folder of group) batch.update(this.songEntryRef(folder.id, songId), { name })
        await batch.commit()
      }
    } catch (error) {
      throw failure('No se pudo renombrar la canción.', error)
    }
  }

  async replaceSongContent(songId: string, song: Song): Promise<void> {
    const content = serializeSong(song)
    assertContentFits(content)
    try {
      if (!(await getDoc(this.songRef(songId))).exists()) {
        throw new LibraryError('not-found', 'La canción ya no existe en tu biblioteca.')
      }
      await updateDoc(this.songRef(songId), { content, updatedAt: serverTimestamp() })
    } catch (error) {
      throw failure('No se pudo actualizar la canción.', error)
    }
  }

  // --- references -----------------------------------------------------------

  async findSongFolders(songId: string): Promise<LibraryFolder[]> {
    try {
      const folders = await this.listAllFolders()
      const checks = await Promise.all(
        folders.map((folder) => getDoc(this.songEntryRef(folder.id, songId))),
      )
      return folders.filter((_, index) => checks[index].exists())
    } catch (error) {
      throw failure('No se pudieron comprobar las referencias de la canción.', error)
    }
  }

  async addSongReference(songId: string, folderId: string): Promise<void> {
    try {
      const name = await this.songName(songId)
      await this.assertExists(this.folderRef(folderId), 'La carpeta de destino ya no existe.')
      const entry: SongEntryDocument = {
        type: 'song',
        songId,
        name,
        createdAt: serverTimestamp(),
      }
      await setDoc(this.songEntryRef(folderId, songId), entry)
    } catch (error) {
      throw failure('No se pudo añadir la canción a la carpeta.', error)
    }
  }

  async removeSongReference(songId: string, folderId: string): Promise<void> {
    try {
      const folders = await this.findSongFolders(songId)
      if (folders.length <= 1) {
        throw new LibraryError(
          'last-reference',
          'Es la única carpeta que contiene esta canción. Elimina la canción de la biblioteca si ya no la quieres.',
        )
      }
      await deleteDoc(this.songEntryRef(folderId, songId))
    } catch (error) {
      throw failure('No se pudo quitar la canción de la carpeta.', error)
    }
  }

  async moveSong(songId: string, fromFolderId: string, toFolderId: string): Promise<void> {
    if (fromFolderId === toFolderId) return
    try {
      const name = await this.songName(songId)
      await this.assertExists(this.folderRef(toFolderId), 'La carpeta de destino ya no existe.')
      // Add and remove in one commit: the old reference only goes away if the new one lands.
      const batch = writeBatch(this.db)
      const entry: SongEntryDocument = {
        type: 'song',
        songId,
        name,
        createdAt: serverTimestamp(),
      }
      batch.set(this.songEntryRef(toFolderId, songId), entry)
      batch.delete(this.songEntryRef(fromFolderId, songId))
      await batch.commit()
    } catch (error) {
      throw failure('No se pudo mover la canción.', error)
    }
  }

  async deleteSong(songId: string): Promise<void> {
    try {
      const folders = await this.findSongFolders(songId)
      const groups = chunk(folders, ITEMS_PER_BATCH)
      // References go first; the song itself goes with the last batch. Stopping half-way
      // leaves a song that still exists, never a reference to a missing song.
      for (const group of groups.slice(0, -1)) {
        const batch = writeBatch(this.db)
        for (const folder of group) batch.delete(this.songEntryRef(folder.id, songId))
        await batch.commit()
      }
      const last = writeBatch(this.db)
      for (const folder of groups.at(-1) ?? []) last.delete(this.songEntryRef(folder.id, songId))
      last.delete(this.songRef(songId))
      await last.commit()
    } catch (error) {
      throw failure('No se pudo eliminar la canción.', error)
    }
  }

  private async songName(songId: string): Promise<string> {
    const snapshot = await getDoc(this.songRef(songId))
    if (!snapshot.exists()) throw new LibraryError('not-found', 'La canción ya no existe.')
    return String(snapshot.data().name ?? '')
  }

  private async assertExists(ref: DocumentReference, message: string): Promise<void> {
    if (!(await getDoc(ref)).exists()) throw new LibraryError('not-found', message)
  }
}
