// Progress lives in this browser's localStorage. No account, no server.
import { createEmptyCard, fsrs, Rating, State, TypeConvert, type Card as FsrsCard, type Grade } from 'ts-fsrs'

const KEY = 'video-vocab:v1'
/** New cards per module per day. */
export const NEW_PER_DAY = 10

type Progress = {
  version: 1
  cards: Record<string, FsrsCard>
  /** New cards introduced per local date and module, e.g. {"2026-12-17|01-shots": 10}. */
  newByDay: Record<string, number>
  reviews: number
  /** Best drill score per drill item, e.g. {"03-reverse-engineer/ad-id": {score: 9, total: 18, date: "2026-12-17"}}. */
  drills: Record<string, { score: number; total: number; date: string }>
}

const scheduler = fsrs()

const empty = (): Progress => ({ version: 1, cards: {}, newByDay: {}, reviews: 0, drills: {} })

function revive(raw: unknown): Progress {
  const p = raw as Progress
  if (!p || p.version !== 1 || typeof p.cards !== 'object') throw new Error('Not a progress file')
  const cards: Record<string, FsrsCard> = {}
  for (const [k, c] of Object.entries(p.cards)) cards[k] = TypeConvert.card(c)
  return { version: 1, cards, newByDay: p.newByDay ?? {}, reviews: p.reviews ?? 0, drills: p.drills ?? {} }
}

function load(): Progress {
  try {
    const s = localStorage.getItem(KEY)
    return s ? revive(JSON.parse(s)) : empty()
  } catch {
    return empty()
  }
}

let state = load()
const save = () => localStorage.setItem(KEY, JSON.stringify(state))

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isNew = (key: string) => !state.cards[key]
export const isDue = (key: string, now = new Date()) => {
  const c = state.cards[key]
  return !!c && c.due.getTime() <= now.getTime()
}
const dayKey = (moduleId: string) => `${today()}|${moduleId}`
export const newLeftToday = (moduleId: string) => Math.max(0, NEW_PER_DAY - (state.newByDay[dayKey(moduleId)] ?? 0))
export const totalReviews = () => state.reviews
export const isLearned = (key: string) => {
  const c = state.cards[key]
  return !!c && c.state === State.Review
}

/** Record an answer. Returns the next due date. */
export function grade(key: string, rating: Grade): Date {
  const now = new Date()
  let card = state.cards[key]
  if (!card) {
    card = createEmptyCard(now)
    const d = dayKey(key.split('/')[0]) // card keys are "<moduleId>/<cardId>"
    state.newByDay[d] = (state.newByDay[d] ?? 0) + 1
  }
  const next = scheduler.next(card, now, rating).card
  state.cards[key] = next
  state.reviews++
  save()
  return next.due
}

/** Put cards into the study queue as due now (used for terms missed in a drill). New cards are not counted against the daily new-card cap. */
export function pushDue(keys: string[]) {
  const now = new Date()
  for (const k of keys) {
    const c = state.cards[k]
    state.cards[k] = c ? { ...c, due: now } : createEmptyCard(now)
  }
  save()
}

export function recordDrill(key: string, score: number, total: number) {
  const prev = state.drills[key]
  if (!prev || score / total >= prev.score / prev.total) state.drills[key] = { score, total, date: today() }
  save()
}
export const drillResult = (key: string) => state.drills[key]

export { Rating }

export const exportJson = () => JSON.stringify(state, null, 2)

export function importJson(text: string) {
  state = revive(JSON.parse(text))
  save()
}

export function reset() {
  state = empty()
  save()
}
