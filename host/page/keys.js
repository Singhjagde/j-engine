// Turns the browser's names for keys into the numbers that the engine uses, which are GLFW's.

const PLACES = {
  Space: 32, Quote: 39, Comma: 44, Minus: 45, Period: 46, Slash: 47, Semicolon: 59, Equal: 61,
  BracketLeft: 91, Backslash: 92, BracketRight: 93, Backquote: 96, IntlBackslash: 161,
  Escape: 256, Enter: 257, Tab: 258, Backspace: 259, Insert: 260, Delete: 261,
  ArrowRight: 262, ArrowLeft: 263, ArrowDown: 264, ArrowUp: 265, PageUp: 266, PageDown: 267, Home: 268, End: 269,
  CapsLock: 280, ScrollLock: 281, NumLock: 282, PrintScreen: 283, Pause: 284,
  NumpadDecimal: 330, NumpadDivide: 331, NumpadMultiply: 332, NumpadSubtract: 333, NumpadAdd: 334, NumpadEnter: 335, NumpadEqual: 336,
  ShiftLeft: 340, ControlLeft: 341, AltLeft: 342, MetaLeft: 343, ShiftRight: 344, ControlRight: 345, AltRight: 346, MetaRight: 347, ContextMenu: 348
}
for (let i = 0; i < 26; i++) PLACES['Key' + String.fromCharCode(65 + i)] = 65 + i
for (let i = 0; i < 10; i++) { PLACES['Digit' + i] = 48 + i; PLACES['Numpad' + i] = 320 + i }
for (let i = 1; i < 25; i++) PLACES['F' + i] = 289 + i

/** The key at this spot on a US keyboard, or 0. */
export const placeOf = e => PLACES[e.code] ?? 0

/** What a key means with this keyboard's layout: the capital letter it types, or the key itself. */
export function meaningOf (e, place) {
  // Digits keep their place, because some layouts type them only together with Shift.
  if (place >= 48 && place <= 57 || place > 162) return place
  if (e.key.length !== 1 || e.key === ' ') return place
  const letter = e.key.toUpperCase().charCodeAt(0)
  if (letter >= 65 && letter <= 90) return letter
  return !e.shiftKey && !e.altKey && letter > 32 && letter < 127 ? letter : place
}

/** Shift is 1, Ctrl 2, Alt 4 and the Command or Windows key 8. */
export function modsOf (e) {
  // The AltGr key types letters; Windows reports it as Ctrl and Alt together.
  const typing = e.getModifierState?.('AltGraph')
  return (e.shiftKey ? 1 : 0) | (e.ctrlKey && !typing ? 2 : 0) | (e.altKey && !typing ? 4 : 0) | (e.metaKey ? 8 : 0)
}

/**
 * Keys that belong to the browser: full screen, its tools, its address bar, its tabs and reload.
 * Ctrl+Shift+C is not among them, because F12 opens the same tools and the editor copies a path with it.
 */
export function isBrowserKey (e) {
  if (e.key === 'F11' || e.key === 'F12') return !e.shiftKey && !e.ctrlKey
  if (!e.ctrlKey && !e.metaKey) return false
  const key = e.key.toLowerCase()
  return key === 'tab' || (e.shiftKey ? 'ijrtnw' : 'lrtnw').includes(key)
}
