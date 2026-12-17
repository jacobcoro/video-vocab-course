// Firestore rules tests. Run with: npm run test:rules
// (starts the Firestore emulator through firebase-tools; needs Java 11+).
import { readFileSync } from 'node:fs'
import { test, before, after, beforeEach } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, deleteDoc } from 'firebase/firestore'

let env
const progress = { version: 1, cards: {}, newByDay: {}, reviews: 0, drills: {}, misses: {} }
const userDoc = (name) => ({ displayName: name, lastActive: serverTimestamp(), progress })

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-video-vocab',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
  })
})
after(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users/bob'), { displayName: 'Bob', lastActive: new Date(), progress })
    await setDoc(doc(db, 'admins/boss'), { note: 'admin' })
  })
})

const as = (uid) => env.authenticatedContext(uid).firestore()

test('a learner can create, read and update their own doc', async () => {
  const db = as('alice')
  await assertSucceeds(setDoc(doc(db, 'users/alice'), userDoc('Alice')))
  await assertSucceeds(getDoc(doc(db, 'users/alice')))
  await assertSucceeds(setDoc(doc(db, 'users/alice'), userDoc('Alice A')))
})

test('a learner cannot read another learner (cross-user read denied)', async () => {
  await assertFails(getDoc(doc(as('alice'), 'users/bob')))
})

test('a learner cannot write another learner', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/bob'), userDoc('Hacked')))
  await assertFails(deleteDoc(doc(as('alice'), 'users/bob')))
})

test('a learner cannot list all users', async () => {
  await assertFails(getDocs(collection(as('alice'), 'users')))
})

test('signed-out visitors cannot read or write anything', async () => {
  const db = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(doc(db, 'users/bob')))
  await assertFails(getDocs(collection(db, 'users')))
  await assertFails(setDoc(doc(db, 'users/anon'), userDoc('Anon')))
  await assertFails(getDoc(doc(db, 'admins/boss')))
})

test('extra fields and a fake lastActive are rejected', async () => {
  const db = as('alice')
  await assertFails(setDoc(doc(db, 'users/alice'), { ...userDoc('Alice'), role: 'admin' }))
  await assertFails(setDoc(doc(db, 'users/alice'), { ...userDoc('Alice'), lastActive: new Date(0) }))
})

test('an admin can read and list all users', async () => {
  const db = as('boss')
  await assertSucceeds(getDoc(doc(db, 'users/bob')))
  await assertSucceeds(getDocs(collection(db, 'users')))
})

test('an admin cannot write other learners', async () => {
  await assertFails(setDoc(doc(as('boss'), 'users/bob'), userDoc('Changed')))
})

test('admin docs: you can check only your own, and nobody can create one', async () => {
  await assertSucceeds(getDoc(doc(as('boss'), 'admins/boss')))
  await assertSucceeds(getDoc(doc(as('alice'), 'admins/alice')))
  await assertFails(getDoc(doc(as('alice'), 'admins/boss')))
  await assertFails(setDoc(doc(as('alice'), 'admins/alice'), { note: 'me' }))
})
