import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkedSignedUrl } from './storage-cases.mjs'

const key = 'users/synthetic/trips/fixture/cover/sample.png'
const route = '/storage/v1/object/sign/trip-covers/' + key
const local = 'http://gateway:8000' + route

test('accepts a signed URL only for the expected local object', () => {
  const url = local + '?token=synthetic'
  const checked = checkedSignedUrl(url, key)
  assert.equal(checked.href, url)
})

for (const [label, url] of [
  ['another host', 'http://other:8000' + route + '?token=synthetic'],
  ['another port', 'http://gateway:8080' + route + '?token=synthetic'],
  ['user information', 'http://synthetic@gateway:8000' + route + '?token=synthetic'],
  ['another object', local.replace('sample.png', 'other.png') + '?token=synthetic'],
  ['a missing token', local],
  ['a duplicate token', local + '?token=a&token=b'],
  ['an unexpected query parameter', local + '?token=a&download=1']
]) {
  test('refuses ' + label + ' before fetching', () => {
    assert.throws(() => checkedSignedUrl(url, key))
  })
}
