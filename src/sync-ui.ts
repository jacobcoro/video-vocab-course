// Optional "Sign in with Google to sync" control in the header. The Firebase code (cloud.ts)
// is loaded on demand: only after a click, or on later visits by someone who signed in before.
import type { SyncStatus } from './cloud'

const FLAG = 'video-vocab:signed-in'
let cloud: Promise<typeof import('./cloud')> | undefined
let rerender: () => void = () => {}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function loadCloud() {
  if (!cloud) {
    cloud = import('./cloud').then((c) => {
      c.init(() => rerender())
      c.onStatus(paint)
      return c
    })
  }
  return cloud
}

function paint(s: SyncStatus) {
  const el = document.getElementById('sync')
  if (!el) return
  if (!s.user) {
    el.innerHTML = `<button type="button" class="btn small" id="sync-in">Sign in with Google to sync</button>`
    el.querySelector<HTMLButtonElement>('#sync-in')!.onclick = signIn
    return
  }
  const label = { idle: '', syncing: 'Syncing…', synced: 'Synced', error: 'Sync error' }[s.state]
  const first = (s.user.displayName ?? 'you').split(' ')[0]
  el.innerHTML = `<span class="sync-state ${s.state}" title="${esc(s.error ?? '')}">${label} · ${esc(first)}</span>
    <button type="button" class="linkish" id="sync-out">Sign out</button>`
  el.querySelector<HTMLButtonElement>('#sync-out')!.onclick = async () => {
    localStorage.removeItem(FLAG)
    await (await loadCloud()).signOutNow()
  }
}

async function signIn() {
  const btn = document.querySelector<HTMLButtonElement>('#sync-in')
  if (btn) btn.disabled = true
  try {
    const c = await loadCloud()
    await c.signIn()
    localStorage.setItem(FLAG, '1')
  } catch (e) {
    const code = (e as { code?: string }).code ?? ''
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') alert('Sign-in failed. Please try again.')
    if (btn) btn.disabled = false
  }
}

/** Call once at startup. `onMerged` re-renders the current screen when cloud progress changes local progress. */
export function initSync(onMerged: () => void) {
  rerender = onMerged
  const el = document.getElementById('sync')
  if (localStorage.getItem(FLAG) === '1') loadCloud()
  else if (el) paint({ user: null, state: 'idle' })
}

export const isSignedInHere = () => localStorage.getItem(FLAG) === '1'
