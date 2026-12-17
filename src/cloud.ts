// Firebase code. Loaded only when a learner signs in (or signed in before), so the
// signed-out course never downloads it. Imports only auth + firestore.
import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { collection, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore/lite'
import { firebaseConfig } from './firebase-config'
import * as store from './store'

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

export type SyncStatus = { user: User | null; state: 'idle' | 'syncing' | 'synced' | 'error'; error?: string }
let status: SyncStatus = { user: null, state: 'idle' }
const watchers = new Set<(s: SyncStatus) => void>()
const set = (s: Partial<SyncStatus>) => {
  status = { ...status, ...s }
  watchers.forEach((fn) => fn(status))
}
export const onStatus = (fn: (s: SyncStatus) => void) => (watchers.add(fn), fn(status), () => watchers.delete(fn))

let timer: ReturnType<typeof setTimeout> | undefined
let stopListening: (() => void) | undefined

/** Read the cloud copy, merge it in (newest review per card wins), then write the merged result.
 *  Merging on every write means two open devices never overwrite each other's reviews. */
async function push(user: User, onMerged: () => void) {
  set({ state: 'syncing' })
  try {
    const snap = await getDoc(doc(db, 'users', user.uid))
    const remote = snap.exists() ? snap.data().progress : undefined
    if (remote && store.merge(remote)) onMerged()
    await setDoc(doc(db, 'users', user.uid), {
      displayName: user.displayName ?? 'Learner',
      lastActive: serverTimestamp(),
      progress: store.snapshot(),
    })
    set({ state: 'synced', error: undefined })
  } catch (e) {
    set({ state: 'error', error: (e as Error).message })
  }
}

async function start(user: User, onMerged: () => void) {
  localStorage.setItem('video-vocab:signed-in', '1')
  set({ user })
  await push(user, onMerged)
  stopListening?.()
  stopListening = store.onChange(() => {
    clearTimeout(timer)
    timer = setTimeout(() => push(user, onMerged), 1500)
  })
}

export function init(onMerged: () => void) {
  onAuthStateChanged(auth, (user) => {
    if (user) start(user, onMerged)
    else {
      stopListening?.()
      stopListening = undefined
      clearTimeout(timer)
      set({ user: null, state: 'idle' })
    }
  })
}

export const signIn = () => signInWithPopup(auth, new GoogleAuthProvider())
export const signOutNow = () => signOut(auth)

// ---------- Admin ----------
export async function isAdmin(): Promise<boolean> {
  const u = auth.currentUser
  if (!u) return false
  try {
    return (await getDoc(doc(db, 'admins', u.uid))).exists()
  } catch {
    return false
  }
}

export type Learner = { uid: string; displayName: string; lastActive: Date | null; progress: unknown }
export async function learners(): Promise<Learner[]> {
  const snap = await getDocs(collection(db, 'users'))
  return snap.docs.map((d) => {
    const x = d.data()
    return { uid: d.id, displayName: x.displayName ?? '', lastActive: (x.lastActive as Timestamp | null)?.toDate() ?? null, progress: x.progress }
  })
}
