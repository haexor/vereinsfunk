import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { modelSource } from './fetchModel.mjs'

test('reads the model of the web image, also from a Windows checkout', () => {
  const dockerfile = readFileSync(new URL('../../web/Dockerfile', import.meta.url), 'utf8').replace(/\r?\n/g, '\n')
  const { url, checksum } = modelSource(dockerfile)
  assert.deepEqual(modelSource(dockerfile.replace(/\n/g, '\r\n')), { url, checksum })
  assert.match(url, /^https:\/\/.+\.onnx$/)
  assert.equal(checksum.length, 64)
  assert.throws(() => modelSource('FROM node'), /kein Modell/)
})
