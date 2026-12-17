// Progress lives in this browser's localStorage. Optional Google sign-in (sync.ts) mirrors it to Firestore.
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
  /** Times each card was answered "Again" or missed in a drill. Used for the admin's most-missed list. */
  misses: Record<string, number>
}

const scheduler = fsrs()

const empty = (): Progress => ({ version: 1, cards: {}, newByDay: {}, reviews: 0, drills: {}, misses: {} })

function revive(raw: unknown): Progress {
  const p = raw as Progress
  if (!p || p.version !== 1 || typeof p.cards !== 'object') throw new Error('Not a progress file')
  const cards: Record<string, FsrsCard> = {}
  for (const [k, c] of Object.entries(p.cards)) cards[k] = TypeConvert.card(c)
  return { version: 1, cards, newByDay: p.newByDay ?? {}, reviews: p.reviews ?? 0, drills: p.drills ?? {}, misses: p.misses ?? {} }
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
const listeners = new Set<() => void>()
/** Called after every local change (used by sync to mirror progress to the cloud). */
export const onChange = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn))
const save = (notify = true) => {
  localStorage.setItem(KEY, JSON.stringify(state))
  if (notify) listeners.forEach((fn) => fn())
}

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
  if (rating === Rating.Again) state.misses[key] = (state.misses[key] ?? 0) + 1
  save()
  return next.due
}

/** Put cards into the study queue as due now (used for terms missed in a drill). New cards are not counted against the daily new-card cap. */
export function pushDue(keys: string[]) {
  const now = new Date()
  for (const k of keys) {
    const c = state.cards[k]
    state.cards[k] = c ? { ...c, due: now } : createEmptyCard(now)
    state.misses[k] = (state.misses[k] ?? 0) + 1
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

/** Plain JSON copy of progress (dates as ISO strings). */
export const snapshot = (): Progress => JSON.parse(JSON.stringify(state))

const reviewedAt = (c: FsrsCard) => (c.last_review ? new Date(c.last_review).getTime() : 0)

/** Merge another copy of progress (e.g. from the cloud) into this one.
 *  Per card, the record with the most recent review wins. Drill bests and counters keep the larger value.
 *  Returns true if local progress changed. */
export function merge(raw: unknown): boolean {
  const other = revive(raw)
  const before = JSON.stringify(state)
  for (const [k, c] of Object.entries(other.cards)) {
    const mine = state.cards[k]
    if (!mine || reviewedAt(c) > reviewedAt(mine) || (reviewedAt(c) === reviewedAt(mine) && c.reps > mine.reps)) state.cards[k] = c
  }
  for (const [k, d] of Object.entries(other.drills)) {
    const mine = state.drills[k]
    if (!mine || d.score / d.total > mine.score / mine.total) state.drills[k] = d
  }
  for (const [k, n] of Object.entries(other.newByDay)) state.newByDay[k] = Math.max(state.newByDay[k] ?? 0, n)
  for (const [k, n] of Object.entries(other.misses)) state.misses[k] = Math.max(state.misses[k] ?? 0, n)
  state.reviews = Math.max(state.reviews, other.reviews)
  const changed = JSON.stringify(state) !== before
  if (changed) save(false)
  return changed
}

export const exportJson = () => JSON.stringify(state, null, 2)

export function importJson(text: string) {
  state = revive(JSON.parse(text))
  save()
}

export function reset() {
  state = empty()
  save()
}
