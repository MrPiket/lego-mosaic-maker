// Zero-dependency server: serves the built app and stores saved trials on disk.
//
//   DATA_DIR/images/<sha256>.jpg   uploaded photos, deduplicated by content
//   DATA_DIR/trials/<uuid>.json    saved trials (crop + settings + resulting mosaic)

import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'

const PORT = Number(process.env.PORT ?? 8080)
const DATA_DIR = resolve(process.env.DATA_DIR ?? './data')
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? './dist')
const IMAGES = join(DATA_DIR, 'images')
const TRIALS = join(DATA_DIR, 'trials')
const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const MAX_JSON_BYTES = 2 * 1024 * 1024

const IMAGE_ID = /^[a-f0-9]{64}$/
const TRIAL_ID = /^[a-f0-9-]{36}$/
const TRIAL_FIELDS = ['name', 'imageId', 'imageName', 'crop', 'settings', 'inventory', 'indices', 'counts']

// The app only talks to its own origin. MediaPipe compiles WASM at runtime and React sets inline styles.
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function send(res, status, body, headers = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body)
  res.writeHead(status, { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers })
  res.end(payload)
}

async function readBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'File too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8'))
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(400, 'Invalid JSON')
  }
}

/** Write via a temp file so a crash never leaves a half-written trial behind. */
async function writeAtomic(path, data) {
  const tmp = `${path}.${randomUUID()}.tmp`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumberArray = (v) => Array.isArray(v) && v.length <= 16 && v.every((n) => Number.isFinite(n))

function pickTrialFields(input) {
  if (!isObject(input)) throw new HttpError(400, 'Expected an object')
  const out = {}
  for (const key of TRIAL_FIELDS) if (key in input) out[key] = input[key]
  if ('imageId' in out && (typeof out.imageId !== 'string' || !IMAGE_ID.test(out.imageId))) {
    throw new HttpError(400, 'Invalid imageId')
  }
  if ('indices' in out && (typeof out.indices !== 'string' || !/^[0-9]{1,10000}$/.test(out.indices))) {
    throw new HttpError(400, 'Invalid indices')
  }
  if ('counts' in out && !isNumberArray(out.counts)) throw new HttpError(400, 'Invalid counts')
  for (const key of ['crop', 'settings', 'inventory']) {
    if (key in out && !isObject(out[key])) throw new HttpError(400, `Invalid ${key}`)
  }
  if ('name' in out) out.name = String(out.name).slice(0, 200)
  if ('imageName' in out) out.imageName = String(out.imageName).slice(0, 200)
  return out
}

async function readTrial(id) {
  if (!TRIAL_ID.test(id)) throw new HttpError(404, 'Not found')
  try {
    return JSON.parse(await readFile(join(TRIALS, `${id}.json`), 'utf8'))
  } catch {
    throw new HttpError(404, 'Not found')
  }
}

async function listTrials() {
  const files = (await readdir(TRIALS)).filter((f) => f.endsWith('.json'))
  const trials = await Promise.all(
    files.map(async (f) => {
      try {
        return JSON.parse(await readFile(join(TRIALS, f), 'utf8'))
      } catch {
        console.error(`Skipping unreadable trial ${f}`)
        return null
      }
    }),
  )
  return trials.filter(isObject).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

async function imageExists(id) {
  return stat(join(IMAGES, `${id}.jpg`)).then(() => true, () => false)
}

/** Remove an image once no trial points at it any more. */
async function collectImage(imageId) {
  const stillUsed = (await listTrials()).some((t) => t.imageId === imageId)
  if (!stillUsed) await rm(join(IMAGES, `${imageId}.jpg`), { force: true })
}

async function handleApi(req, res, path) {
  const method = req.method
  const parts = path.split('/').filter(Boolean).slice(1) // drop "api"

  if (parts[0] === 'health' && method === 'GET') return send(res, 200, { ok: true })

  if (parts[0] === 'images') {
    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req, MAX_IMAGE_BYTES)
      if (body.length < 3 || body[0] !== 0xff || body[1] !== 0xd8) throw new HttpError(415, 'Expected a JPEG')
      const id = createHash('sha256').update(body).digest('hex')
      if (!(await imageExists(id))) await writeAtomic(join(IMAGES, `${id}.jpg`), body)
      return send(res, 201, { id })
    }
    if (parts.length === 2 && method === 'GET') {
      if (!IMAGE_ID.test(parts[1]) || !(await imageExists(parts[1]))) throw new HttpError(404, 'Not found')
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' })
      return createReadStream(join(IMAGES, `${parts[1]}.jpg`)).pipe(res)
    }
  }

  if (parts[0] === 'trials') {
    if (parts.length === 1 && method === 'GET') return send(res, 200, await listTrials())
    if (parts.length === 1 && method === 'POST') {
      const fields = pickTrialFields(await readJson(req))
      for (const key of TRIAL_FIELDS) if (!(key in fields)) throw new HttpError(400, `Missing ${key}`)
      if (!(await imageExists(fields.imageId))) throw new HttpError(400, 'Image does not exist')
      const now = new Date().toISOString()
      const trial = { id: randomUUID(), ...fields, createdAt: now, updatedAt: now }
      await writeAtomic(join(TRIALS, `${trial.id}.json`), JSON.stringify(trial))
      return send(res, 201, trial)
    }
    if (parts.length === 2 && method === 'GET') return send(res, 200, await readTrial(parts[1]))
    if (parts.length === 2 && method === 'PATCH') {
      const current = await readTrial(parts[1])
      const fields = pickTrialFields(await readJson(req))
      if (fields.imageId && !(await imageExists(fields.imageId))) throw new HttpError(400, 'Image does not exist')
      const trial = { ...current, ...fields, id: current.id, updatedAt: new Date().toISOString() }
      await writeAtomic(join(TRIALS, `${trial.id}.json`), JSON.stringify(trial))
      if (current.imageId !== trial.imageId) await collectImage(current.imageId)
      return send(res, 200, trial)
    }
    if (parts.length === 2 && method === 'DELETE') {
      const trial = await readTrial(parts[1])
      await rm(join(TRIALS, `${trial.id}.json`), { force: true })
      await collectImage(trial.imageId)
      return send(res, 204)
    }
  }

  throw new HttpError(404, 'Not found')
}

async function serveStatic(req, res, path) {
  let decoded
  try {
    decoded = decodeURIComponent(path)
  } catch {
    throw new HttpError(400, 'Bad path')
  }
  const target = normalize(join(STATIC_DIR, decoded))
  const inside = target.startsWith(STATIC_DIR + sep)
  const file = inside && (await stat(target).then((s) => s.isFile(), () => false)) ? target : join(STATIC_DIR, 'index.html')
  const ext = extname(file)
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    // Vite fingerprints everything under /assets; index.html must always be revalidated.
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=86400',
  })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).pipe(res)
}

await mkdir(IMAGES, { recursive: true })
await mkdir(TRIALS, { recursive: true })

createServer(async (req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value)
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path.startsWith('/api/')) await handleApi(req, res, path)
    else if (req.method === 'GET' || req.method === 'HEAD') await serveStatic(req, res, path)
    else throw new HttpError(405, 'Method not allowed')
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500
    if (status === 500) console.error(err)
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Internal error' : err.message })
    else res.end()
  }
}).listen(PORT, () => {
  console.log(`lego-mosaic-maker listening on :${PORT} (data in ${DATA_DIR})`)
})
