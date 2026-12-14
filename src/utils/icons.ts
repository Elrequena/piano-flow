const svg = (path: string): string =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">${path}</svg>`

export const ICONS = {
  play: svg('<path d="M8 5v14l11-7z"/>'),
  pause: svg('<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>'),
  restart: svg('<path d="M6 5h2v14H6zM9 12l10 7V5z"/>'),
  back: svg('<path d="M11 6v12L2 12zM22 6v12l-9-6z"/>'),
  forward: svg('<path d="M13 6v12l9-6zM2 6v12l9-6z"/>'),
  fullscreen: svg(
    '<path d="M5 5h5v2H7v3H5zM14 5h5v5h-2V7h-3zM5 14h2v3h3v2H5zM17 14h2v5h-5v-2h3z"/>',
  ),
  exitFullscreen: svg(
    '<path d="M8 5h2v5H5V8h3zM14 5h2v3h3v2h-5zM5 14h5v5H8v-3H5zM14 14h5v2h-3v3h-2z"/>',
  ),
  loop: svg('<path d="M7 7h10v3l4-4-4-4v3H5v6h2zM17 17H7v-3l-4 4 4 4v-3h12v-6h-2z"/>'),
  settings: svg(
    '<path d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.4h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z"/>',
  ),
  folder: svg(
    '<path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z"/>',
  ),
  note: svg('<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3z"/>'),
  more: svg(
    '<path d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>',
  ),
  add: svg('<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z"/>'),
  up: svg('<path d="M4 12l1.4 1.4L11 7.8V20h2V7.8l5.6 5.6L20 12l-8-8z"/>'),
  close: svg(
    '<path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/>',
  ),
} as const

export interface HandIconSet {
  left: string
  both: string
  right: string
}

/** An outlined right hand seen from the back (thumb on the left); spans x 2.2 to 18.3. */
const HAND =
  '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M9 21c-3 0-4.3-2-4.8-4.2L3 12.8a1.3 1.3 0 0 1 2.2-1.2L7 14V6a1.3 1.3 0 0 1 2.6 0v5-7.5a1.3 1.3 0 0 1 2.6 0V11V4.5a1.3 1.3 0 0 1 2.6 0V11V7a1.3 1.3 0 0 1 2.6 0v8.2c0 3.4-2 5.8-5.4 5.8z"/></g>'

/**
 * Left / both / right icons. The thumbs point inward, as if the hands rested on the keys.
 * "Both" is drawn on a wider canvas so its two hands keep the single-hand size and height.
 */
export const HAND_ICONS: HandIconSet = {
  right: svg(`<g transform="translate(1.7 0)">${HAND}</g>`),
  left: svg(`<g transform="translate(22.3 0) scale(-1 1)">${HAND}</g>`),
  both:
    '<svg viewBox="0 0 36 24" width="36" height="24" fill="currentColor" aria-hidden="true">' +
    `<g transform="translate(17.3 0)">${HAND}</g>` +
    `<g transform="translate(18.7 0) scale(-1 1)">${HAND}</g></svg>`,
}
