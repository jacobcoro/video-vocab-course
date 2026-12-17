// Course content is data: one JSON file per module in content/modules/.
// Cards carry a `media` object so later modules can use video clips
// ({type: "video"}) and scenario drills can add their own fields.

/** `sound: true` means the clip needs audio to answer (shown with a tap-for-sound button).
 *  `type: "text"` is a written scenario or definition (Module 4 metrics) shown as a panel; it has no src. */
export type Media =
  | { type: 'image' | 'video'; src: string; alt: string; poster?: string; sound?: boolean }
  | { type: 'text'; text: string; alt: string }

/** Where a definition or number comes from. */
export type Source = { label: string; url: string }

export type Card = {
  id: string
  term: string
  category: string
  definition: string
  use_when: string
  prompt_phrase: string
  media: Media
  /** Source pages for the definition and any numbers (Module 4 onward). */
  sources?: Source[]
  /** A real example elsewhere in the course, e.g. a drill ad's first 3 seconds. */
  example?: { label: string; href: string }
}

export type Module = {
  id: string
  number: number
  title: string
  summary: string
  drill: string
  categories: string[]
  /** Optional question text per category, e.g. {"shot size": "Which shot size is this?"}. */
  questions?: Record<string, string>
  /** Label for prompt_phrase in answers. Default: "In a prompt or brief". */
  phrase_label?: string
  lesson: string[]
  cards: Card[]
}

const files = import.meta.glob<Module>('../content/modules/*.json', { eager: true, import: 'default' })

export const modules: Module[] = Object.values(files).sort((a, b) => a.number - b.number)

export function getModule(id: string): Module | undefined {
  return modules.find((m) => m.id === id)
}

/** Card ids are namespaced by module so modules can reuse short ids. */
export const cardKey = (m: Module, c: Card) => `${m.id}/${c.id}`

export const mediaUrl = (src: string) => import.meta.env.BASE_URL + src

// ---------- Drills ----------
// A drill asks the learner to label real footage with course terms. Answer values are card ids
// from the module/category named in the field definition.

export type DrillField = { key: string; label: string; module: string; category: string }

export type DrillShot = {
  start: number
  /** Optional end; defaults to the next shot's start (or the ad's end). Use it to leave out end cards. */
  end?: number
  /** Card id per field key, e.g. {size: "close-up", angle: "eye-level", move: "static"}. */
  answer: Record<string, string>
  /** Other card ids also accepted for a field when the boundary is genuinely blurry. */
  also?: Record<string, string[]>
  /** How the shot is joined to the previous one: an editing card id, or plain text like "straight cut". */
  edit_in: string
  purpose: string
}

export type DrillItem = {
  id: string
  brand: string
  title: string
  platform: 'youtube'
  video_id: string
  url: string
  duration: number
  why: string
  shots: DrillShot[]
}

/** Reverse-engineer drill: label each shot of a real ad. */
export type ShotDrill = {
  id: string
  kind?: 'shots'
  module: string
  title: string
  intro: string
  fields: DrillField[]
  items: DrillItem[]
}

/** Diagnose drill: read an ad's numbers and retention curve, pick the problem and the fix. */
export type Choice = { options: string[]; answer: number }
export type DiagnoseItem = {
  id: string
  title: string
  platform: string
  /** [label, value] rows shown as a table. */
  numbers: [string, string][]
  /** Share of impressions still watching at second t (illustrative). */
  curve: { t: number; pct: number }[]
  marker?: { t: number; label: string }
  diagnosis: Choice
  fix: Choice
  explain: string
  sources: Source[]
  /** Card keys ("<module>/<card>") pushed into the review queue when the item is missed. */
  concepts: string[]
}
export type DiagnoseDrill = {
  id: string
  kind: 'diagnose'
  module: string
  title: string
  intro: string
  items: DiagnoseItem[]
}

export type Drill = ShotDrill | DiagnoseDrill

const drillFiles = import.meta.glob<Drill>('../content/drills/*.json', { eager: true, import: 'default' })
export const drills: Drill[] = Object.values(drillFiles)
export const getDrill = (id: string) => drills.find((d) => d.id === id)
export const drillsForModule = (moduleId: string) => drills.filter((d) => d.module === moduleId)

/** Look up a card by module id and card id. */
export function findCard(moduleId: string, cardId: string): { m: Module; c: Card } | undefined {
  const m = getModule(moduleId)
  const c = m?.cards.find((x) => x.id === cardId)
  return m && c ? { m, c } : undefined
}
