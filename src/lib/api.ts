import type { Crop } from './browser.ts'
import type { MosaicSettings } from './mosaic.ts'
import type { Inventory } from './palette.ts'

/** A saved attempt: everything needed to reopen it in the editor or print its instructions. */
export interface Trial {
  id: string
  name: string
  imageId: string
  imageName: string
  crop: Crop
  settings: MosaicSettings
  inventory: Inventory
  /** One digit per stud (palette index), row-major. */
  indices: string
  counts: number[]
  createdAt: string
  updatedAt: string
}

export type TrialInput = Omit<Trial, 'id' | 'createdAt' | 'updatedAt'>

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? `Error ${res.status}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  uploadImage: (blob: Blob) =>
    request<{ id: string }>('/api/images', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }),
  imageUrl: (id: string) => `/api/images/${id}`,
  listTrials: () => request<Trial[]>('/api/trials'),
  createTrial: (input: TrialInput) => request<Trial>('/api/trials', json('POST', input)),
  updateTrial: (id: string, input: Partial<TrialInput>) => request<Trial>(`/api/trials/${id}`, json('PATCH', input)),
  deleteTrial: (id: string) => request<void>(`/api/trials/${id}`, { method: 'DELETE' }),
}
