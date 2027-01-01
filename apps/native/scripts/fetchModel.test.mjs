import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { modelSource } from './fetchModel.mjs'

test('reads the model of the web image', () => {
  const { url, checksum } = modelSource(readFileSync(new URL('../../web/Dockerfile', import.meta.url), 'utf8'))
  assert.match(url, /^https:\/\/.+\.onnx$/)
  assert.equal(checksum.length, 64)
  assert.throws(() => modelSource('FROM node'), /kein Modell/)
})
