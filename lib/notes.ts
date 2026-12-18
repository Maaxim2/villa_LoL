/**
 * Game notes are plain strings that start with an icon tag, e.g. "[capture] Max capture Ahri !".
 * The app draws the tag as one of its own hextech icons. Notes saved before the tags (with an
 * emoji in front) are read the same way.
 */

export const NOTE_ICONS = [
  "penta", "multikill", "capture", "build", "goal", "map", "streak", "mvp", "rank", "mastery",
  "impose", "chest", "ticket", "theme", "bet", "draft", "king", "heist", "contract", "ban", "order", "villa", "mode", "fatigue",
] as const;
export type NoteIcon = (typeof NOTE_ICONS)[number];

const LEGACY: Record<string, NoteIcon> = {
  "⚡": "multikill", "🎟": "ticket", "🎰": "chest", "🃏": "capture", "🕵": "contract", "🔄": "draft",
  "👑": "king", "🎲": "bet", "🎭": "theme", "🧭": "order", "🚫": "ban", "🛠": "build", "🎯": "goal",
  "🎴": "capture", "🗺": "map", "🎮": "mode", "🌟": "mastery", "⬆": "rank", "📜": "impose", "🏆": "villa",
};

export function parseNote(n: string): { icon?: NoteIcon; text: string } {
  const tag = /^\[([a-z]+)\]\s*/.exec(n);
  if (tag && (NOTE_ICONS as readonly string[]).includes(tag[1])) return { icon: tag[1] as NoteIcon, text: n.slice(tag[0].length) };
  // Older notes: a leading emoji (with its variation selector), and ✅ / ❌ inside the text.
  const m = /^(\p{Extended_Pictographic})️?\s*/u.exec(n);
  const clean = (t: string) => t.replace(/\s*[✅❌]️?\s*/gu, " ").replace(/\s+/g, " ").trim();
  if (!m) return { text: clean(n) };
  const text = clean(n.slice(m[0].length));
  const icon = m[1] === "🔥" ? (/PENTAKILL/.test(text) ? "penta" : "streak") : LEGACY[m[1]];
  return { icon, text };
}
