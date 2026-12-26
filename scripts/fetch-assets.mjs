// Puts the background-removal runtime in public/ so the app works offline on the LAN:
// the MediaPipe WASM files from node_modules and the multiclass selfie model.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite'
// Pinned so a tampered or changed "latest" model is rejected instead of shipped.
const MODEL_SHA256 = 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'
const WASM_SRC = 'node_modules/@mediapipe/tasks-vision/wasm'
const WASM_DST = 'public/mediapipe'
const MODEL_DST = 'public/models/selfie_multiclass_256x256.tflite'

await mkdir(WASM_DST, { recursive: true })
for (const file of await readdir(WASM_SRC)) {
  if (file.startsWith('vision_wasm')) await copyFile(join(WASM_SRC, file), join(WASM_DST, file))
}

const haveModel = await stat(MODEL_DST).then((s) => s.size > 0, () => false)
if (!haveModel) {
  await mkdir('public/models', { recursive: true })
  console.log('Downloading segmentation model…')
  const res = await fetch(MODEL_URL)
  if (!res.ok) throw new Error(`Could not download the model: ${res.status}`)
  const model = Buffer.from(await res.arrayBuffer())
  const digest = createHash('sha256').update(model).digest('hex')
  if (digest !== MODEL_SHA256) throw new Error(`Model checksum mismatch: got ${digest}`)
  await writeFile(MODEL_DST, model)
}
