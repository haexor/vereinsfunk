import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

// specs/012: Freistellen auf dem Geraet. Das Foto geht an keinen Dienst, geladen werden nur Modell und Rechenkern
// vom eigenen Server. In einem Worker, weil die Seite sonst mehrere Sekunden stillsteht.

ort.env.wasm.wasmPaths = { wasm: wasmUrl }
// Mehr braeuchte besondere Kopfzeilen, die fremde Bilder und Skripte der App aussperren.
ort.env.wasm.numThreads = 1

export interface CutoutRequest {
  input: Float32Array<ArrayBuffer>
  width: number
  height: number
}
export type CutoutReply = { mask: Float32Array } | { error: string }

self.onmessage = async ({ data: { input, width, height } }: MessageEvent<CutoutRequest>) => {
  try {
    const session = await ort.InferenceSession.create('/models/modnet.onnx', { executionProviders: ['wasm'] })
    const result = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, height, width]) })
    const mask = result[session.outputNames[0]!]?.data
    if (!(mask instanceof Float32Array) || mask.length !== width * height) throw new Error('unexpected_mask')
    self.postMessage({ mask } satisfies CutoutReply)
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies CutoutReply)
  }
}
