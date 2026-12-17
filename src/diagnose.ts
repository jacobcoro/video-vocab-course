// "Diagnose the metrics" drill: an ad's numbers plus a retention curve drawn from the numbers.
// The learner picks the problem and the fix; the answer key is in the JSON (no live model).
import { findCard, getModule, type DiagnoseDrill, type DiagnoseItem } from './content'
import * as store from './store'

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const itemKey = (d: DiagnoseDrill, it: DiagnoseItem) => `${d.id}/${it.id}`

function shuffled(n: number): number[] {
  const a = [...Array(n).keys()]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------- Retention chart (single series SVG line, hover tooltip, data table) ----------
const fmtPct = (p: number) => `${Number.isInteger(p) ? p : p.toFixed(1)}%`

export function retentionChart(it: DiagnoseItem): string {
  const W = 400, H = 230, L = 40, R = 16, T = 14, B = 34
  const pts = it.curve
  const maxT = pts[pts.length - 1].t
  const x = (t: number) => L + (t / maxT) * (W - L - R)
  const y = (p: number) => T + (1 - p / 100) * (H - T - B)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.pct).toFixed(1)}`).join('')
  const yTicks = [0, 25, 50, 75, 100]
  const step = maxT <= 15 ? 3 : 5
  const xTicks = [...Array(Math.floor(maxT / step) + 1).keys()].map((i) => i * step)
  const at3 = pts.find((p) => p.t === 3)
  const end = pts[pts.length - 1]
  const mk = it.marker
  const mkPt = mk ? pts.find((p) => p.t === mk.t) : undefined
  const summary = `Retention curve: ${pts.map((p) => `${p.t} s ${fmtPct(p.pct)}`).join(', ')}.`
  return `
  <figure class="chart" data-max="${maxT}">
    <figcaption class="chart-title">Viewers still watching, by second <span class="muted">(% of impressions · illustrative numbers)</span></figcaption>
    <div class="chart-box">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}">
        ${yTicks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join('')}
        ${xTicks.map((t) => `<text class="tick" x="${x(t)}" y="${H - B + 16}" text-anchor="middle">${t}s</text>`).join('')}
        <text class="tick" x="${W - R}" y="${H - 4}" text-anchor="end">seconds</text>
        ${mk ? `<line class="ref" x1="${x(mk.t)}" x2="${x(mk.t)}" y1="${T}" y2="${H - B}"/><text class="ref-label" x="${x(mk.t) + 4}" y="${T + 10}">${esc(mk.label)}</text>` : ''}
        <path class="series" d="${path}"/>
        ${at3 ? `<circle class="dot" cx="${x(3)}" cy="${y(at3.pct)}" r="4.5"/><text class="val" x="${x(3) + 8}" y="${y(at3.pct) - 8}">3 s: ${fmtPct(at3.pct)}</text>` : ''}
        ${mkPt && mk!.t !== 3 ? `<circle class="dot" cx="${x(mkPt.t)}" cy="${y(mkPt.pct)}" r="4.5"/>` : ''}
        <circle class="dot" cx="${x(end.t)}" cy="${y(end.pct)}" r="4.5"/><text class="val" x="${x(end.t) - 6}" y="${y(end.pct) - 10}" text-anchor="end">${fmtPct(end.pct)}</text>
        <g class="hover" style="display:none"><line class="cross" y1="${T}" y2="${H - B}"/><circle class="dot" r="4.5"/></g>
        <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/>
      </svg>
      <div class="tip" hidden></div>
    </div>
    <details class="chart-table"><summary>Show the data as a table</summary>
      <table><thead><tr><th>Second</th><th>Still watching</th></tr></thead>
      <tbody>${pts.map((p) => `<tr><td>${p.t} s</td><td>${fmtPct(p.pct)}</td></tr>`).join('')}</tbody></table>
    </details>
  </figure>`
}

function wireChart(root: HTMLElement, it: DiagnoseItem) {
  const svg = root.querySelector<SVGSVGElement>('.chart svg')
  if (!svg) return
  const tip = root.querySelector<HTMLDivElement>('.chart .tip')!
  const g = svg.querySelector<SVGGElement>('.hover')!
  const cross = g.querySelector('line')!
  const dot = g.querySelector('circle')!
  const W = 400, H = 230, L = 40, R = 16, T = 14, B = 34
  const maxT = it.curve[it.curve.length - 1].t
  const move = (clientX: number) => {
    const r = svg.getBoundingClientRect()
    const vx = ((clientX - r.left) / r.width) * W
    const t = ((vx - L) / (W - L - R)) * maxT
    const p = it.curve.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
    const px = L + (p.t / maxT) * (W - L - R)
    const py = T + (1 - p.pct / 100) * (H - T - B)
    g.style.display = ""
    cross.setAttribute('x1', String(px))
    cross.setAttribute('x2', String(px))
    dot.setAttribute('cx', String(px))
    dot.setAttribute('cy', String(py))
    tip.hidden = false
    tip.textContent = `${p.t} s: ${fmtPct(p.pct)} still watching`
    tip.style.left = `${(px / W) * 100}%`
    tip.style.top = `${(py / H) * 100}%`
  }
  const hit = svg.querySelector('.hit')!
  hit.addEventListener('pointermove', (e) => move((e as PointerEvent).clientX))
  hit.addEventListener('pointerdown', (e) => move((e as PointerEvent).clientX))
  hit.addEventListener('pointerleave', () => {
    g.style.display = "none"
    tip.hidden = true
  })
}

// ---------- Screens ----------
export function diagnoseList(app: HTMLElement, d: DiagnoseDrill) {
  const m = getModule(d.module)
  app.innerHTML = `
    <a class="back" href="#/m/${d.module}">← Module ${m?.number ?? ''}</a>
    <h1>${esc(d.title)}</h1>
    <p>${esc(d.intro)}</p>
    <div class="drill-list">
      ${d.items
        .map((it, i) => {
          const r = store.drillResult(itemKey(d, it))
          return `<a class="drill-item" href="#/drill/${d.id}/${it.id}">
            <strong>Case ${i + 1}: ${esc(it.title)}</strong>
            <span>${esc(it.platform)}</span>
            <span class="best">${r ? `Best: ${r.score}/${r.total}` : 'Not tried yet'}</span>
          </a>`
        })
        .join('')}
    </div>`
}

export function diagnoseItem(app: HTMLElement, d: DiagnoseDrill, it: DiagnoseItem) {
  const idx = d.items.indexOf(it)
  const nextItem = d.items[idx + 1]
  const orders = { diagnosis: shuffled(4), fix: shuffled(4) }
  const group = (key: 'diagnosis' | 'fix', legend: string) => `
    <fieldset class="pick" data-key="${key}">
      <legend>${legend}</legend>
      ${orders[key]
        .map(
          (o) => `<label class="opt"><input type="radio" name="${key}" value="${o}" /> <span>${esc(it[key].options[o])}</span></label>`,
        )
        .join('')}
    </fieldset>`

  app.innerHTML = `
    <a class="back" href="#/drill/${d.id}">← All cases</a>
    <h1>Case ${idx + 1}: ${esc(it.title)}</h1>
    <p class="muted">${esc(it.platform)} · illustrative numbers</p>
    <div class="diag">
      <div class="diag-data">
        <table class="numbers"><tbody>${it.numbers.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
        ${retentionChart(it)}
      </div>
      <form class="diag-form">
        ${group('diagnosis', 'What is the main problem?')}
        ${group('fix', 'What is the best fix?')}
        <div class="actions"><button class="btn primary" id="check" type="submit" disabled>Check</button></div>
        <div id="result"></div>
      </form>
    </div>`
  wireChart(app, it)

  const form = app.querySelector<HTMLFormElement>('.diag-form')!
  const btn = form.querySelector<HTMLButtonElement>('#check')!
  form.onchange = () => (btn.disabled = !(form.diagnosis.value && form.fix.value))
  form.onsubmit = (e) => {
    e.preventDefault()
    let score = 0
    for (const key of ['diagnosis', 'fix'] as const) {
      const picked = Number((form.elements.namedItem(key) as RadioNodeList).value)
      const right = it[key].answer
      if (picked === right) score++
      form.querySelectorAll<HTMLLabelElement>(`fieldset[data-key="${key}"] .opt`).forEach((l) => {
        const input = l.querySelector('input')!
        input.disabled = true
        const v = Number(input.value)
        if (v === right) l.classList.add('right')
        else if (v === picked) l.classList.add('wrong')
      })
    }
    btn.disabled = true
    const missed = score < 2 ? it.concepts.filter((k) => findCard(k.split('/')[0], k.split('/')[1])) : []
    if (missed.length) store.pushDue(missed)
    store.recordDrill(itemKey(d, it), score, 2)
    const terms = missed.map((k) => findCard(k.split('/')[0], k.split('/')[1])!.c.term)
    app.querySelector('#result')!.innerHTML = `
      <div class="answer ${score === 2 ? 'ok' : 'miss'}">
        <p class="verdict">${score === 2 ? 'Both right.' : score === 1 ? '1 of 2 right.' : 'Not this time.'}</p>
        <p><b>Problem:</b> ${esc(it.diagnosis.options[it.diagnosis.answer])}. <b>Fix:</b> ${esc(it.fix.options[it.fix.answer])}.</p>
        <p>${esc(it.explain)}</p>
        <p class="sources">Source${it.sources.length > 1 ? 's' : ''}: ${it.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ')}</p>
        ${terms.length ? `<p>Added to your review queue: ${terms.map(esc).join(', ')}.</p>` : ''}
        <div class="actions">
          <a class="btn" href="#/drill/${d.id}">All cases</a>
          ${nextItem ? `<a class="btn primary" href="#/drill/${d.id}/${nextItem.id}">Next case</a>` : `<a class="btn primary" href="#/">Home</a>`}
        </div>
      </div>`
  }
}
