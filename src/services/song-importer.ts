import { SongImportError, type Song } from '../models/song.ts'
import { parseSongJson } from './json-parser.ts'
import { parseMidi } from './midi-parser.ts'

const MAX_FILE_BYTES = 20 * 1024 * 1024
const SUPPORTED_EXTENSIONS = ['mid', 'midi', 'json']

function splitFileName(fileName: string): { baseName: string; extension: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot === -1) return { baseName: fileName, extension: '' }
  return { baseName: fileName.slice(0, dot), extension: fileName.slice(dot + 1).toLowerCase() }
}

/** Reads a user file entirely in the browser and converts it into a Song. */
export async function importSongFile(file: File): Promise<Song> {
  const { baseName, extension } = splitFileName(file.name)
  if (!SUPPORTED_EXTENSIONS.includes(extension)) {
    throw new SongImportError('Formato no admitido. Usa archivos .mid, .midi o .json.')
  }
  if (file.size === 0) throw new SongImportError('El archivo está vacío.')
  if (file.size > MAX_FILE_BYTES) {
    throw new SongImportError('El archivo es demasiado grande (máximo 20 MB).')
  }
  if (extension === 'json') return parseSongJson(await file.text(), baseName)
  return parseMidi(await file.arrayBuffer(), baseName)
}
