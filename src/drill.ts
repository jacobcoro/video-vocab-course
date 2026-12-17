// Reverse-engineer drill: watch a real ad (embedded from its official source), label each shot,
// then compare with the stored answer key. Missed terms go into the flashcard queue as due now.
import { cardKey, findCard, getModule, type ShotDrill as Drill, type DrillItem } from './content'
import * as store from './store'

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

const embedUrl = (item: DrillItem, start = 0, autoplay = false) =>
  `https://www.youtube-nocookie.com/embed/${item.video_id}?playsinline=1&rel=0&modestbranding=1&start=${Math.floor(start)}${autoplay ? '&autoplay=1&mute=1' : ''}`

const itemKey = (d: Drill, item: DrillItem) => `${d.id}/${item.id}`

function termOf(moduleId: string, id: string) {
  return findCard(moduleId, id)?.c.term ?? id
}

export function drillList(app: HTMLElement, d: Drill) {
  const m = getModule(d.module)
  app.innerHTML = `
    <a class="back" href="#/m/${d.module}">← Module ${m?.number ?? ''}</a>
    <h1>${esc(d.title)}</h1>
    <p>${esc(d.intro)}</p>
    <div class="drill-list">
      ${d.items
        .map((it) => {
          const r = store.drillResult(itemKey(d, it))
          return `<a class="drill-item" href="#/drill/${d.id}/${it.id}">
            <strong>${esc(it.brand)}</strong>
            <span>${esc(it.title)} · ${it.shots.length} shots · ${fmt(it.duration)}</span>
            <span class="best">${r ? `Best: ${r.score}/${r.total}` : 'Not tried yet'}</span>
          </a>`
        })
        .join('')}
    </div>`
}

export function drillItem(app: HTMLElement, d: Drill, item: DrillItem) {
  const options = (fieldIdx: number) => {
    const f = d.fields[fieldIdx]
    const m = getModule(f.module)!
    return m.cards
      .filter((c) => c.category === f.category)
      .map((c) => `<option value="${c.id}">${esc(c.term)}</option>`)
      .join('')
  }
  const ends = item.shots.map((s, i) => s.end ?? item.shots[i + 1]?.start ?? item.duration)

  app.innerHTML = `
    <a class="back" href="#/drill/${d.id}">← All ads</a>
    <h1>${esc(item.brand)}: ${esc(item.title)}</h1>
    <p class="muted">Official source: <a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.url)}</a></p>
    <div class="drill">
      <div class="player-wrap">
        <iframe id="player" src="${embedUrl(item)}" title="${esc(item.brand)} ad" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
      </div>
      <div class="drill-form">
        <p>Watch the ad, then label each shot. Tap a time to jump there.</p>
        <ol class="shots">
          ${item.shots
            .map(
              (s, i) => `
            <li class="shot" data-i="${i}">
              <button type="button" class="seek" data-t="${s.start}">▶ ${s.start.toFixed(1)}–${ends[i].toFixed(1)} s</button>
              <div class="selects">
                ${d.fields
                  .map(
                    (f, fi) => `<label>${esc(f.label)}
                      <select data-field="${f.key}"><option value="">Choose…</option>${options(fi)}</select>
                    </label>`,
                  )
                  .join('')}
              </div>
              <div class="key" hidden></div>
            </li>`,
            )
            .join('')}
        </ol>
        <div class="actions"><button class="btn primary" id="check">Check answers</button></div>
        <div id="result"></div>
      </div>
    </div>`

  const player = app.querySelector<HTMLIFrameElement>('#player')!
  app.querySelectorAll<HTMLButtonElement>('.seek').forEach((b) => {
    b.onclick = () => {
      player.src = embedUrl(item, Number(b.dataset.t), true)
      player.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  })

  app.querySelector<HTMLButtonElement>('#check')!.onclick = () => {
    let score = 0
    const total = item.shots.length * d.fields.length
    const missed = new Map<string, string>() // card key -> term
    app.querySelectorAll<HTMLLIElement>('.shot').forEach((li) => {
      const shot = item.shots[Number(li.dataset.i)]
      const lines: string[] = []
      for (const f of d.fields) {
        const sel = li.querySelector<HTMLSelectElement>(`select[data-field="${f.key}"]`)!
        const want = shot.answer[f.key]
        const ok = [want, ...(shot.also?.[f.key] ?? [])].includes(sel.value)
        sel.classList.add(ok ? 'right' : 'wrong')
        sel.disabled = true
        if (ok) score++
        else {
          const hit = findCard(f.module, want)
          if (hit) missed.set(cardKey(hit.m, hit.c), hit.c.term)
        }
        const also = shot.also?.[f.key]?.map((x) => termOf(f.module, x)).join(' or ')
        lines.push(
          `<span class="${ok ? 'ok' : 'miss'}">${esc(f.label)}: <b>${esc(termOf(f.module, want))}</b>${also ? ` <small>(also accepted: ${esc(also)})</small>` : ''}</span>`,
        )
      }
      const edit = termOf('03-light-composition-editing', shot.edit_in)
      const key = li.querySelector<HTMLDivElement>('.key')!
      key.innerHTML = `${lines.join('')}<span>Cut in: ${esc(edit)}</span><span class="purpose">${esc(shot.purpose)}</span>`
      key.hidden = false
    })
    store.pushDue([...missed.keys()])
    store.recordDrill(itemKey(d, item), score, total)
    const btn = app.querySelector<HTMLButtonElement>('#check')!
    btn.disabled = true
    app.querySelector('#result')!.innerHTML = `
      <div class="answer ${score / total >= 0.7 ? 'ok' : 'miss'}">
        <p class="verdict">You got ${score} of ${total}.</p>
        ${
          missed.size
            ? `<p>${missed.size} term${missed.size === 1 ? '' : 's'} added to your review queue: ${[...missed.values()].map(esc).join(', ')}.</p>`
            : '<p>Nothing missed. Nice.</p>'
        }
        <div class="actions"><a class="btn" href="#/drill/${d.id}">Other ads</a><a class="btn primary" href="#/">Home</a></div>
      </div>`
  }
}
