import type { Midi } from '@tonejs/midi'

type MidiModule = { Midi?: typeof Midi; default?: { Midi: typeof Midi } }

let cached: Promise<typeof Midi> | undefined

/**
 * Loads @tonejs/midi on demand (it is only needed when a MIDI file is opened).
 * The package is CommonJS: bundlers expose `Midi` as a named export while Node
 * only exposes it through `default`, so both shapes are accepted.
 */
export function loadMidiClass(): Promise<typeof Midi> {
  cached ??= import('@tonejs/midi').then((module: MidiModule) => {
    const MidiClass = module.Midi ?? module.default?.Midi
    if (!MidiClass) throw new Error('No se pudo cargar el intérprete MIDI.')
    return MidiClass
  })
  return cached
}
