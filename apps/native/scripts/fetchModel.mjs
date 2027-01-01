// Das Modell zum Freistellen von Kartenfotos (specs/012) liegt nicht im Repository. Adresse und Pruefsumme
// stehen nur im Dockerfile der Web-App; der App-Build liest sie von dort.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const dockerfile = new URL('../../web/Dockerfile', import.meta.url)
const target = new URL('../../web/public/models/modnet.onnx', import.meta.url)

export function modelSource(text) {
  const found = /^ADD --checksum=sha256:([0-9a-f]{64}).*\\\r?\n\s+(https:\S+\.onnx) /m.exec(text)
  if (!found) throw new Error('Im Dockerfile der Web-App steht kein Modell mit Pruefsumme')
  return { checksum: found[1], url: found[2] }
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

export async function fetchModel() {
  const { checksum, url } = modelSource(await readFile(dockerfile, 'utf8'))
  const present = await readFile(target).catch(() => null)
  if (present && sha256(present) === checksum) return
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Das Modell liess sich nicht laden (${response.status})`)
  const data = Buffer.from(await response.arrayBuffer())
  if (sha256(data) !== checksum) throw new Error('Das geladene Modell hat die falsche Pruefsumme')
  await mkdir(new URL('.', target), { recursive: true })
  await writeFile(target, data)
}
