# Piano Flow

Visual piano practice: load a MIDI or JSON song and watch the notes fall onto a keyboard,
Synthesia-style. No audio, no sheet music, everything runs in the browser.

## Commands

```powershell
pnpm dev       # development server
pnpm build     # type-check + production build (dist/)
pnpm test      # unit tests (node:test, no extra framework)
pnpm lint      # ESLint
pnpm format    # Prettier
pnpm deploy    # build + publish dist/ to GitHub Pages (gh-pages)
```

## Structure

```
src/
  app.ts, main.ts          composition root
  components/              piano-roll, piano-keyboard (Canvas 2D), playback-controls,
                           octave-range, settings-panel, file-loader, toast
  models/                  MidiNote, Song, AppSettings (types and limits)
  services/                midi-parser, json-parser, song-importer, note-index,
                           playback-engine (virtual clock), settings-repository (interface + validation)
  storage/                 localStorage implementation of SettingsRepository
  utils/                   note, color, time, keyboard-layout, dom helpers
tests/                     node:test suites
```

## JSON song format (version 1)

```json
{
  "version": 1,
  "name": "Für Elise",
  "duration": 180,
  "tempo": 120,
  "notes": [{ "pitch": 76, "start": 0, "duration": 0.5, "velocity": 0.8, "channel": 0, "track": 0 }]
}
```

`pitch` 0-127 (60 = C4), `start`/`duration` in seconds, `velocity` 0-1. `velocity`, `channel` and
`track` are optional. The song duration is never shorter than the end of its last note.

## Technical decisions

- Both formats become the same `Song` model through `createSong`, which sorts notes and computes the duration.
- `PlaybackEngine` is a virtual clock (anchor position + injectable time source). Speed, pause and seek re-anchor it, so there is no drift.
- `keyboard-layout` is the only source of horizontal positions; keyboard and piano roll both use it.
- Octave colors are keyed by octave number, so changing the visible range never changes a color.
- Percussion MIDI tracks are skipped (their pitches are drum sounds). `@tonejs/midi` is loaded lazily.
- Settings: invalid fields fall back to defaults one by one; unreadable stored data is reported and never overwritten until the user changes something. The UI only knows `SettingsRepository`.
- Tests use `node --test` with Node's native TypeScript support; only `@types/node` was added.
- ESLint runs through `scripts/typescript6-for-eslint.cjs` because typescript-eslint does not support TypeScript 7 yet (`typescript6` devDependency). Build and type-checking use TypeScript 7.
- `vite.config.ts` keeps `base: '/piano-flow/'` for GitHub Pages.
