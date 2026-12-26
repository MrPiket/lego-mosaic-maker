import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision'

// Served by the app itself (see scripts/fetch-assets.mjs), so it works without internet.
const WASM_PATH = '/mediapipe'
const MODEL_PATH = '/models/selfie_multiclass_256x256.tflite'

let segmenter: Promise<ImageSegmenter> | null = null

function getSegmenter(): Promise<ImageSegmenter> {
  segmenter ??= FilesetResolver.forVisionTasks(WASM_PATH).then((fileset) =>
    ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    }),
  )
  segmenter.catch(() => (segmenter = null))
  return segmenter
}

/**
 * Masks for `img` packed in one canvas the size of the model output:
 * red = person (anything but the model's class 0, background), green = face skin
 * (class 3), blue = hair (class 1).
 */
export async function segmentPerson(img: HTMLImageElement): Promise<HTMLCanvasElement> {
  const seg = await getSegmenter()
  return new Promise((resolve, reject) => {
    try {
      seg.segment(img, (result) => {
        const masks = result.confidenceMasks
        const bg = masks?.[0]
        if (!masks || !bg || masks.length < 4) return reject(new Error('Segmentation returned no masks'))
        const { width, height } = bg
        const data = bg.getAsFloat32Array()
        const hair = masks[1].getAsFloat32Array()
        const face = masks[3].getAsFloat32Array()
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')!
        const out = ctx.createImageData(width, height)
        for (let i = 0; i < data.length; i++) {
          out.data[i * 4] = Math.round((1 - data[i]) * 255)
          out.data[i * 4 + 1] = Math.round(face[i] * 255)
          out.data[i * 4 + 2] = Math.round(hair[i] * 255)
          out.data[i * 4 + 3] = 255
        }
        ctx.putImageData(out, 0, 0)
        result.close()
        resolve(canvas)
      })
    } catch (err) {
      reject(err)
    }
  })
}
