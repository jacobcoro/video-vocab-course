// #/admin: learner progress for course admins. Firestore rules decide who can read it:
// only accounts with a document at admins/{uid} can list users.
import { findCard, modules } from './content'
import { loadCloud } from './sync-ui'

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

type P = { cards?: Record<string, { due: string }>; misses?: Record<string, number>; reviews?: number }

const ago = (d: Date | null) => {
  if (!d) return '—'
  const m = Math.round((Date.now() - d.getTime()) / 60000)
  if (m < 60) return `${m} min ago`
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`
  return d.toISOString().slice(0, 10)
}

export async function admin(app: HTMLElement) {
  app.innerHTML = `<p class="muted">Loading…</p>`
  const c = await loadCloud()
  await c.auth.authStateReady()
  if (!c.auth.currentUser || !(await c.isAdmin())) {
    app.innerHTML = `<h1>Admin</h1><p>This page is only for course admins. ${c.auth.currentUser ? 'Your account is not an admin.' : 'Sign in first.'}</p><p><a href="#/">← Home</a></p>`
    return
  }
  let rows
  try {
    rows = await c.learners()
  } catch (e) {
    app.innerHTML = `<h1>Admin</h1><p>Could not load learners: ${esc((e as Error).message)}</p>`
    return
  }
  rows.sort((a, b) => (b.lastActive?.getTime() ?? 0) - (a.lastActive?.getTime() ?? 0))
  const now = Date.now()
  const missTotals = new Map<string, { n: number; learners: number }>()
  const body = rows
    .map((r) => {
      const p = (r.progress ?? {}) as P
      const keys = Object.keys(p.cards ?? {})
      const due = keys.filter((k) => new Date(p.cards![k].due).getTime() <= now).length
      for (const [k, n] of Object.entries(p.misses ?? {})) {
        const t = missTotals.get(k) ?? { n: 0, learners: 0 }
        missTotals.set(k, { n: t.n + n, learners: t.learners + 1 })
      }
      const perModule = modules
        .map((m) => `<td>${keys.filter((k) => k.startsWith(m.id + '/')).length}/${m.cards.length}</td>`)
        .join('')
      return `<tr><td>${esc(r.displayName || 'Learner')}</td><td>${ago(r.lastActive)}</td>${perModule}<td>${due}</td><td>${p.reviews ?? 0}</td></tr>`
    })
    .join('')
  const missed = [...missTotals.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10)
  app.innerHTML = `
    <h1>Learners</h1>
    <p class="muted">${rows.length} learner${rows.length === 1 ? '' : 's'} signed in so far.</p>
    <div class="table-wrap"><table class="admin">
      <thead><tr><th>Learner</th><th>Last active</th>${modules.map((m) => `<th>M${m.number} seen</th>`).join('')}<th>Due now</th><th>Answers</th></tr></thead>
      <tbody>${body || `<tr><td colspan="${modules.length + 4}">No learners yet.</td></tr>`}</tbody>
    </table></div>
    <h2>Most-missed terms</h2>
    ${
      missed.length
        ? `<ol class="missed">${missed
            .map(([k, t]) => {
              const [mid, cid] = k.split('/')
              const term = findCard(mid, cid)?.c.term ?? k
              return `<li><b>${esc(term)}</b> <span class="muted">missed ${t.n}× by ${t.learners} learner${t.learners === 1 ? '' : 's'}</span></li>`
            })
            .join('')}</ol>`
        : '<p class="muted">No misses recorded yet.</p>'
    }`
}
