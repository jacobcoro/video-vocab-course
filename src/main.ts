import './style.css'
import { cardKey, drillsForModule, getDrill, getModule, mediaUrl, modules, type Card, type Module } from './content'
import { drillItem, drillList } from './drill'
import { diagnoseItem, diagnoseList } from './diagnose'
import * as store from './store'
import { initSync, isSignedInHere } from './sync-ui'

const app = document.getElementById('app')!

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function shuffle<T>(a: T[]): T[] {
  const r = a.slice()
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

function media(c: Card, cls = '') {
  if (c.media.type === 'text') return `<div class="media text-card ${cls}" role="img" aria-label="${esc(c.media.alt)}"><p>${esc(c.media.text)}</p></div>`
  const src = mediaUrl(c.media.src)
  if (c.media.type === 'video') {
    const poster = c.media.poster ? ` poster="${mediaUrl(c.media.poster)}"` : ''
    const video = `<video class="media ${cls}" src="${src}"${poster} muted loop autoplay playsinline disablepictureinpicture preload="metadata" aria-label="Example clip"></video>`
    if (!c.media.sound) return video
    return `<div class="sound-wrap">${video}<button type="button" class="sound-btn" aria-pressed="false">🔊 Tap for sound</button></div>`
  }
  return `<img class="media ${cls}" src="${src}" alt="Example shot" loading="lazy" />`
}

// Only play videos that are on screen, so a lesson page with many clips stays light.
const videoObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target as HTMLVideoElement
    if (e.isIntersecting) v.play().catch(() => {})
    else v.pause()
  }
})
function watchVideos() {
  videoObserver.disconnect() // previous screen's videos are gone
  app.querySelectorAll('video').forEach((v) => {
    v.muted = true
    v.defaultMuted = true
    videoObserver.observe(v)
  })
}

const question = (m: Module, c: Card) =>
  (m.questions?.[c.category] ?? `Which ${c.category} is this?`) + (c.media.type !== 'text' && c.media.sound ? ' Turn the sound on.' : '')

const sources = (c: Card) =>
  c.sources?.length
    ? `<p class="sources">Source${c.sources.length > 1 ? 's' : ''}: ${c.sources
        .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`)
        .join(' · ')}</p>`
    : ''
const example = (c: Card) => (c.example ? `<p class="example"><a href="${esc(c.example.href)}">${esc(c.example.label)} →</a></p>` : '')

// Sound toggle for clips that need audio. Restarting the clip lets the learner hear it from the top.
app.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sound-btn')
  if (!btn) return
  const v = btn.parentElement!.querySelector('video')!
  v.muted = !v.muted
  if (!v.muted) {
    v.currentTime = 0
    v.play().catch(() => {})
  }
  btn.setAttribute('aria-pressed', String(!v.muted))
  btn.textContent = v.muted ? '🔊 Tap for sound' : '🔇 Mute'
})

function moduleStats(m: Module) {
  const keys = m.cards.map((c) => cardKey(m, c))
  const due = keys.filter((k) => store.isDue(k)).length
  const fresh = keys.filter((k) => store.isNew(k)).length
  const learned = keys.filter((k) => store.isLearned(k)).length
  return { due, fresh, learned, seen: keys.length - fresh, total: keys.length }
}

// ---------- Home ----------
function home() {
  app.innerHTML = `
    <section class="intro">
      <h1>Video vocabulary</h1>
      <p>Learn the words directors, editors and AI video tools use. Read the lesson, then practice with image flashcards. Cards you miss come back sooner; cards you know space out.</p>
    </section>
    <section class="modules">
      ${modules
        .map((m) => {
          const s = moduleStats(m)
          const studyable = s.due + Math.min(s.fresh, store.newLeftToday(m.id))
          return `
        <article class="module-card">
          <div class="module-num">Module ${m.number}</div>
          <h2>${esc(m.title)}</h2>
          <p>${esc(m.summary)}</p>
          <dl class="stats">
            <div><dt>Due now</dt><dd>${s.due}</dd></div>
            <div><dt>Seen</dt><dd>${s.seen}/${s.total}</dd></div>
            <div><dt>Learned</dt><dd>${s.learned}</dd></div>
          </dl>
          <div class="actions">
            <a class="btn" href="#/m/${m.id}">Lesson</a>
            <a class="btn primary ${studyable ? '' : 'disabled'}" href="#/m/${m.id}/study">${studyable ? `Study ${studyable}` : 'Nothing due'}</a>
            ${drillsForModule(m.id).map((d) => `<a class="btn" href="#/drill/${d.id}">Drill</a>`).join('')}
          </div>
        </article>`
        })
        .join('')}
    </section>
    <section class="progress-tools">
      <h2>Your progress</h2>
      <p>${store.totalReviews()} answers so far. Up to ${store.NEW_PER_DAY} new cards per module per day. ${isSignedInHere() ? 'Progress is saved in this browser and synced to your Google account.' : 'Progress is saved in this browser. Sign in with Google (top right) to sync it across devices.'}</p>
      <div class="actions">
        <button class="btn" id="export">Export progress</button>
        <label class="btn">Import progress<input type="file" id="import" accept="application/json" hidden /></label>
        <button class="btn danger" id="reset">Reset</button>
      </div>
    </section>`

  document.getElementById('export')!.onclick = () => {
    const blob = new Blob([store.exportJson()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `video-vocab-progress-${store.today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  ;(document.getElementById('import') as HTMLInputElement).onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    try {
      store.importJson(await f.text())
      home()
    } catch {
      alert('That file is not a Video Vocab progress file.')
    }
  }
  document.getElementById('reset')!.onclick = () => {
    if (confirm('Delete all progress in this browser?')) {
      store.reset()
      home()
    }
  }
}

// ---------- Lesson ----------
function lesson(m: Module) {
  app.innerHTML = `
    <a class="back" href="#/">← All modules</a>
    <h1>Module ${m.number}: ${esc(m.title)}</h1>
    ${m.lesson.map((p) => `<p>${esc(p)}</p>`).join('')}
    ${m.categories
      .map(
        (cat) => `
      <h2 class="cat">${esc(cat)}</h2>
      <div class="gallery">
        ${m.cards
          .filter((c) => c.category === cat)
          .map(
            (c) => `
          <figure class="term">
            ${media(c)}
            <figcaption>
              <strong>${esc(c.term)}</strong>
              <span>${esc(c.definition)}</span>
              ${example(c)}${sources(c)}
            </figcaption>
          </figure>`,
          )
          .join('')}
      </div>`,
      )
      .join('')}
    ${drillsForModule(m.id).map((d) => `<p class="drill-link"><a href="#/drill/${d.id}">Drill: ${esc(d.title)} →</a></p>`).join('')}
    <div class="actions sticky"><a class="btn primary" href="#/m/${m.id}/study">Start practice</a></div>`
  watchVideos()
}

// ---------- Study ----------
type Session = { m: Module; queue: Card[]; done: number; firstTry: number; wrongOnce: Set<string> }

function buildQueue(m: Module): Card[] {
  const due = m.cards.filter((c) => store.isDue(cardKey(m, c)))
  const fresh = shuffle(m.cards.filter((c) => store.isNew(cardKey(m, c)))).slice(0, store.newLeftToday(m.id))
  return [...shuffle(due), ...fresh]
}

let keyHandler: ((e: KeyboardEvent) => void) | null = null
const onKey = (h: ((e: KeyboardEvent) => void) | null) => (keyHandler = h)
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  keyHandler?.(e)
})

function study(m: Module) {
  const s: Session = { m, queue: buildQueue(m), done: 0, firstTry: 0, wrongOnce: new Set() }
  next(s)
}

function next(s: Session) {
  const { m } = s
  const card = s.queue[0]
  if (!card) return finish(s)
  const pool = m.cards.filter((c) => c.category === card.category && c.id !== card.id)
  const choices = shuffle([card, ...shuffle(pool).slice(0, 3)])

  app.innerHTML = `
    <div class="study-top">
      <a class="back" href="#/m/${m.id}">← Exit</a>
      <span class="count">${s.queue.length} left</span>
    </div>
    <div class="study">
      <div class="frame">${media(card, 'question')}</div>
      <div class="panel">
        <p class="ask">${esc(question(m, card))}</p>
        <div class="choices">
          ${choices
            .map((c, i) => `<button class="choice" data-id="${c.id}"><kbd>${i + 1}</kbd>${esc(c.term)}</button>`)
            .join('')}
        </div>
        <div id="reveal"></div>
      </div>
    </div>`

  watchVideos()
  const buttons = [...app.querySelectorAll<HTMLButtonElement>('.choice')]
  const pick = (id: string) => answer(s, card, id, buttons)
  buttons.forEach((b) => (b.onclick = () => pick(b.dataset.id!)))
  onKey((e) => {
    const n = Number(e.key)
    if (n >= 1 && n <= choices.length) pick(choices[n - 1].id)
  })
}

function answer(s: Session, card: Card, pickedId: string, buttons: HTMLButtonElement[]) {
  const correct = pickedId === card.id
  const key = cardKey(s.m, card)
  buttons.forEach((b) => {
    b.disabled = true
    if (b.dataset.id === card.id) b.classList.add('right')
    else if (b.dataset.id === pickedId) b.classList.add('wrong')
  })

  const reveal = document.getElementById('reveal')!
  reveal.innerHTML = `
    <div class="answer ${correct ? 'ok' : 'miss'}">
      <p class="verdict">${correct ? 'Correct' : 'Not quite. This card will come back in this session.'}</p>
      <h3>${esc(card.term)}</h3>
      <p>${esc(card.definition)}</p>
      <p><b>Use it to:</b> ${esc(card.use_when)}</p>
      <p><b>${esc(s.m.phrase_label ?? 'In a prompt or brief')}:</b> <code>${esc(card.prompt_phrase)}</code></p>
      ${example(card)}${sources(card)}
    </div>
    <div class="actions">
      ${
        correct
          ? `<button class="btn primary" id="good">Good <kbd>Enter</kbd></button>
             <button class="btn" id="easy">Easy <kbd>E</kbd></button>`
          : `<button class="btn primary" id="cont">Continue <kbd>Enter</kbd></button>`
      }
    </div>`

  if (!correct) {
    store.grade(key, store.Rating.Again)
    s.wrongOnce.add(card.id)
    // Put the missed card back a few places later in this session.
    s.queue.shift()
    s.queue.splice(Math.min(3, s.queue.length), 0, card)
    const go = () => next(s)
    document.getElementById('cont')!.onclick = go
    document.getElementById('cont')!.focus()
    onKey((e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        go()
      }
    })
    return
  }

  const rate = (r: typeof store.Rating.Good | typeof store.Rating.Easy) => {
    store.grade(key, r)
    s.queue.shift()
    s.done++
    if (!s.wrongOnce.has(card.id)) s.firstTry++
    next(s)
  }
  document.getElementById('good')!.onclick = () => rate(store.Rating.Good)
  document.getElementById('easy')!.onclick = () => rate(store.Rating.Easy)
  document.getElementById('good')!.focus()
  onKey((e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      rate(store.Rating.Good)
    } else if (e.key.toLowerCase() === 'e') rate(store.Rating.Easy)
  })
}

function finish(s: Session) {
  onKey(null)
  app.innerHTML = `
    <div class="done">
      <h1>Session done</h1>
      ${
        s.done
          ? `<p>You finished ${s.done} card${s.done === 1 ? '' : 's'}. ${s.firstTry} right on the first try.</p>`
          : `<p>Nothing is due right now. New cards left today: ${store.newLeftToday(s.m.id)}.</p>`
      }
      <div class="actions">
        <a class="btn" href="#/m/${s.m.id}">Back to lesson</a>
        <a class="btn primary" href="#/">Home</a>
      </div>
    </div>`
}

// ---------- Router ----------
function route() {
  onKey(null)
  window.scrollTo(0, 0)
  const [, page, id, sub] = location.hash.split('/')
  if (page === 'admin') return void import('./admin').then((a) => a.admin(app))
  const d = page === 'drill' && id ? getDrill(id) : undefined
  if (d?.kind === 'diagnose') {
    const it = sub ? d.items.find((x) => x.id === sub) : undefined
    return it ? diagnoseItem(app, d, it) : diagnoseList(app, d)
  }
  const item = d && sub ? d.items.find((x) => x.id === sub) : undefined
  if (d && item) return drillItem(app, d, item)
  if (d) return drillList(app, d)
  const m = page === 'm' && id ? getModule(id) : undefined
  if (m && sub === 'study') study(m)
  else if (m) lesson(m)
  else home()
}
window.addEventListener('hashchange', route)
route()
// After sign-in merges cloud progress, refresh screens that show counts. Leave study sessions alone.
initSync(() => {
  const page = location.hash.split('/')[1] ?? ''
  if (page === '' || page === 'admin' || (page === 'drill' && location.hash.split('/').length === 3)) route()
})
