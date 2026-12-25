import assert from 'node:assert/strict'
import test from 'node:test'
import { buildInviteLink, parseInviteHash, captureInviteLink, clearPendingInvite } from '../src/lib/groupInviteLink.js'

const fixture = 'AABBCCDDEEFF0011'
const origin = 'https://example.test'
const base = '/fitness-tracker/'
function browser(hash = '', initial = new Map()) {
  const location = { hash, pathname: base, search: '?other=preserved' }
  return {
    location,
    sessionStorage: {
      getItem: (key) => initial.get(key) ?? null,
      setItem: (key, value) => initial.set(key, value),
      removeItem: (key) => initial.delete(key),
    },
    history: { state: null, replaceState: (_, __, href) => { location.hash = new URL(href, origin).hash; location.search = new URL(href, origin).search } },
    initial,
  }
}

test('copy link uses GitHub Pages base and fragment, never query', () => {
  const url = new URL(buildInviteLink('aabb-ccdd-eeff-0011', origin, base))
  assert.equal(url.pathname, base)
  assert.equal(url.hash, '#join=' + fixture)
  assert.equal(url.search, '')
  assert.equal(buildInviteLink('invalid', origin, base), null)
})
test('strict link parsing, supports hyphenated form', () => {
  assert.deepEqual(parseInviteHash('#join=' + fixture), { code: fixture })
  assert.deepEqual(parseInviteHash('#join=aabb-ccdd-eeff-0011'), { code: fixture })
  assert.deepEqual(parseInviteHash('#join=bad'), { invalid: true })
  assert.deepEqual(parseInviteHash('#join=' + fixture + '&x=1'), { invalid: true })
  assert.equal(parseInviteHash('#access_token=oauth-fixture'), null)
})
test('capture and remove fragment, preserve other URL fields, retain across same-tab auth redirect', () => {
  const b = browser('#join=' + fixture)
  assert.deepEqual(captureInviteLink(b, 1000), { code: fixture })
  assert.equal(b.location.hash, '')
  assert.equal(b.location.search, '?other=preserved')
  b.location.hash = '#access_token=oauth-fixture'
  assert.deepEqual(captureInviteLink(b, 2000), { code: fixture })
  assert.equal(b.location.hash, '#access_token=oauth-fixture')
  clearPendingInvite(b)
  assert.equal(captureInviteLink(b, 2500), null)
})
test('stale session pending link is cleared after 30 minutes', () => {
  const b = browser('#join=' + fixture)
  captureInviteLink(b, 0)
  assert.equal(captureInviteLink(b, 30 * 60 * 1000), null)
  assert.equal(b.initial.size, 0)
})
test('invalid new link replaces previous pending invite', () => {
  const b = browser('#join=' + fixture)
  captureInviteLink(b, 1000)
  b.location.hash = '#join=bad'
  assert.deepEqual(captureInviteLink(b, 2000), { invalid: true })
  assert.equal(captureInviteLink(b, 2001), null)
})
test('storage blocked, valid invite still captured in memory', () => {
  const b = browser('#join=' + fixture)
  b.sessionStorage.setItem = () => { throw Error('blocked') }
  assert.deepEqual(captureInviteLink(b, 1000), { code: fixture })
  assert.equal(b.location.hash, '')
})
