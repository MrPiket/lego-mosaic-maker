import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type Trial } from './lib/api.ts'
import {
  cropToLab,
  decodeIndices,
  faceCrop,
  fitBackground,
  DEFAULT_CROP,
  downloadCanvas,
  encodeIndices,
  loadImage,
  normalizeUpload,
  type Crop,
} from './lib/browser.ts'
import { DEFAULT_SETTINGS, generateMosaic, type MosaicSettings } from './lib/mosaic.ts'
import { DEFAULT_INVENTORY, type Inventory } from './lib/palette.ts'
import { useI18n } from './i18n/context.ts'
import { LANGS } from './i18n/messages.ts'
import { CropEditor } from './components/CropEditor.tsx'
import { Instructions } from './components/Instructions.tsx'
import { MosaicCanvas } from './components/MosaicCanvas.tsx'
import { PartsList } from './components/PartsList.tsx'
import { SavedTrials } from './components/SavedTrials.tsx'
import { SettingsPanel, type MaskState } from './components/SettingsPanel.tsx'
import { segmentPerson } from './lib/segment.ts'
import { Variants } from './components/Variants.tsx'

/** An image open in the editor. */
interface WorkItem {
  key: string
  name: string
  /** Object URL of `blob`. */
  url: string
  img: HTMLImageElement
  /** Kept so every save can (re)upload it: the server deduplicates by content. */
  blob: Blob
  crop: Crop
  settings: MosaicSettings
  /** Person mask for background replacement, computed in the background after loading. */
  mask: HTMLCanvasElement | null
  maskState: MaskState
  /** Once the crop is moved by hand, the automatic face framing leaves it alone. */
  cropTouched: boolean
  /** Saved trial this item was opened from or last saved as. */
  trialId?: string
  trialName: string
}

type View = 'editor' | 'instructions' | 'saved'

const INVENTORY_KEY = 'lego-mosaic.inventory'

function loadInventory(): Inventory {
  try {
    const raw = localStorage.getItem(INVENTORY_KEY)
    return raw ? { ...DEFAULT_INVENTORY, ...JSON.parse(raw) } : DEFAULT_INVENTORY
  } catch {
    return DEFAULT_INVENTORY
  }
}

const baseName = (file: string) => file.replace(/\.[^.]+$/, '')

export default function App() {
  const { t, lang, setLang, colorName, confirmShortage } = useI18n()
  const [items, setItems] = useState<WorkItem[]>([])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [view, setView] = useState<View>('editor')
  const [inventory, setInventory] = useState<Inventory>(loadInventory)
  const [trials, setTrials] = useState<Trial[]>([])
  const [trialsLoading, setTrialsLoading] = useState(true)
  const [trialsError, setTrialsError] = useState<string | null>(null)
  const [instructionsFor, setInstructionsFor] = useState<{ title: string; indices: Uint8Array } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [studs, setStuds] = useState(true)
  const [distant, setDistant] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const mosaicRef = useRef<HTMLCanvasElement | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const active = items.find((i) => i.key === activeKey) ?? null

  useEffect(() => {
    try {
      localStorage.setItem(INVENTORY_KEY, JSON.stringify(inventory))
    } catch {
      // Storage unavailable (private mode): the inventory just won't be remembered.
    }
  }, [inventory])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  const refreshTrials = useCallback(async () => {
    try {
      setTrials(await api.listTrials())
      setTrialsError(null)
    } catch (err) {
      setTrialsError((err as Error).message)
    } finally {
      setTrialsLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshTrials()
  }, [refreshTrials])

  const updateItem = (key: string, patch: Partial<WorkItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const updateActive = (patch: Partial<WorkItem>) => activeKey && updateItem(activeKey, patch)

  const detectPerson = (item: WorkItem) => {
    segmentPerson(item.img).then(
      (mask) => {
        const face = faceCrop(mask, item.img)
        const crop = face && fitBackground(item.img, mask, face, item.settings, inventory)
        setItems((list) =>
          list.map((i) =>
            i.key === item.key ? { ...i, mask, maskState: 'ready', ...(crop && !i.cropTouched ? { crop } : {}) } : i,
          ),
        )
      },
      (err) => {
        console.error(err)
        updateItem(item.key, { maskState: 'error' })
      },
    )
  }

  const addFiles = async (files: FileList | File[]) => {
    const images = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!images.length) return
    setBusy(images.length === 1 ? t('busy.processingOne') : t('busy.processingMany', { count: images.length }))
    const added: WorkItem[] = []
    for (const file of images) {
      try {
        const blob = await normalizeUpload(file)
        const url = URL.createObjectURL(blob)
        const img = await loadImage(url)
        added.push({
          key: crypto.randomUUID(),
          name: file.name,
          url,
          img,
          blob,
          crop: DEFAULT_CROP,
          settings: DEFAULT_SETTINGS,
          mask: null,
          maskState: 'pending',
          cropTouched: false,
          trialName: baseName(file.name),
        })
      } catch {
        setToast(t('toast.openFailed', { name: file.name }))
      }
    }
    setBusy(null)
    if (!added.length) return
    setItems((list) => [...list, ...added])
    setActiveKey(added[0].key)
    setView('editor')
    added.forEach(detectPerson)
  }

  const closeItem = (key: string) => {
    const item = items.find((i) => i.key === key)
    if (item) URL.revokeObjectURL(item.url)
    const rest = items.filter((i) => i.key !== key)
    setItems(rest)
    if (activeKey === key) setActiveKey(rest[0]?.key ?? null)
  }

  const activeImg = active?.img
  const activeCrop = active?.crop
  const activeMask = active?.mask
  const activeSettings = active?.settings
  const lab = useMemo(
    () => (activeImg && activeCrop ? cropToLab(activeImg, activeCrop, activeMask) : null),
    [activeImg, activeCrop, activeMask],
  )
  const result = useMemo(
    () => (lab && activeSettings ? generateMosaic(lab, activeSettings, inventory) : null),
    [lab, activeSettings, inventory],
  )
  // Presets are 9x the work; let them lag behind while dragging the crop.
  const deferredLab = useDeferredValue(lab)

  const save = async (asNew: boolean) => {
    if (!active || !result) return
    if (!confirmShortage(result.counts, inventory, 'save')) return
    setBusy(t('busy.saving'))
    try {
      const { id: imageId } = await api.uploadImage(active.blob)
      const input = {
        name: active.trialName.trim() || baseName(active.name),
        imageId,
        imageName: active.name,
        crop: active.crop,
        settings: active.settings,
        inventory,
        indices: encodeIndices(result.indices),
        counts: result.counts,
      }
      const trial = asNew || !active.trialId ? await api.createTrial(input) : await api.updateTrial(active.trialId, input)
      updateActive({ trialId: trial.id, trialName: trial.name })
      setToast(t(asNew || !active.trialId ? 'toast.designSaved' : 'toast.changesSaved'))
      refreshTrials()
    } catch (err) {
      setToast(t('toast.saveError', { message: (err as Error).message }))
    } finally {
      setBusy(null)
    }
  }

  const openTrial = async (trial: Trial) => {
    const existing = items.find((i) => i.trialId === trial.id)
    if (existing) {
      setActiveKey(existing.key)
      setView('editor')
      return
    }
    setBusy(t('busy.opening'))
    try {
      const res = await fetch(api.imageUrl(trial.imageId))
      if (!res.ok) throw new Error(t('error.designImageMissing'))
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const img = await loadImage(url)
      const item: WorkItem = {
        key: crypto.randomUUID(),
        name: trial.imageName,
        url,
        img,
        blob,
        crop: trial.crop,
        settings: { ...DEFAULT_SETTINGS, ...trial.settings },
        mask: null,
        maskState: 'pending',
        cropTouched: true,
        trialId: trial.id,
        trialName: trial.name,
      }
      setItems((list) => [...list, item])
      detectPerson(item)
      setActiveKey(item.key)
      if (trial.inventory) setInventory(trial.inventory)
      setView('editor')
    } catch (err) {
      setToast((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const deleteTrial = async (trial: Trial) => {
    try {
      await api.deleteTrial(trial.id)
      setItems((list) => list.map((i) => (i.trialId === trial.id ? { ...i, trialId: undefined } : i)))
      setToast(t('toast.designDeleted'))
      refreshTrials()
    } catch (err) {
      setToast(t('toast.deleteError', { message: (err as Error).message }))
    }
  }

  const renameTrial = async (trial: Trial, name: string) => {
    try {
      await api.updateTrial(trial.id, { name })
      setItems((list) => list.map((i) => (i.trialId === trial.id ? { ...i, trialName: name } : i)))
      refreshTrials()
    } catch (err) {
      setToast(t('toast.renameError', { message: (err as Error).message }))
    }
  }

  const instructions =
    instructionsFor ?? (active && result ? { title: active.trialName || active.name, indices: result.indices } : null)

  return (
    <div
      className={`app ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        addFiles(e.dataTransfer.files)
      }}
    >
      <header className="topbar no-print">
        <h1>
          <span className="logo" aria-hidden>
            ▦
          </span>
          {t('app.title')} <small>40179</small>
        </h1>
        <nav className="tabs">
          <button className={view === 'editor' ? 'active' : ''} onClick={() => setView('editor')}>
            {t('tab.editor')}
          </button>
          <button
            className={view === 'instructions' ? 'active' : ''}
            onClick={() => {
              setInstructionsFor(null)
              setView('instructions')
            }}
            disabled={!active}
          >
            {t('tab.instructions')}
          </button>
          <button className={view === 'saved' ? 'active' : ''} onClick={() => setView('saved')}>
            {t('tab.saved')} <span className="badge">{trials.length}</span>
          </button>
        </nav>
        <div className="segmented lang-switch" role="group" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l} className={lang === l ? 'active' : ''} title={t(`lang.${l}`)} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      {view === 'editor' && (
        <main className="editor">
          <aside className="workspace no-print">
            <button className="primary block" onClick={() => fileInput.current?.click()}>
              {t('upload.button')}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <p className="hint">{t('upload.hint')}</p>
            <ul className="work-list">
              {items.map((item) => (
                <li key={item.key} className={item.key === activeKey ? 'active' : ''}>
                  <button className="work-item" onClick={() => setActiveKey(item.key)}>
                    <img src={item.url} alt="" />
                    <span>
                      {item.trialName || item.name}
                      {item.trialId && <em>{t('work.saved')}</em>}
                    </span>
                  </button>
                  <button className="close" title={t('work.close')} onClick={() => closeItem(item.key)}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {active && lab && result ? (
            <>
              <section className="canvas-area">
                <div className="previews">
                  <div className="panel">
                    <h2>{t('panel.crop')}</h2>
                    <CropEditor img={active.img} crop={active.crop} onChange={(crop) => updateActive({ crop, cropTouched: true })} />
                  </div>
                  <div className="panel">
                    <h2>{t('panel.mosaic')}</h2>
                    <MosaicCanvas
                      ref={mosaicRef}
                      indices={result.indices}
                      cell={9}
                      studs={studs}
                      className={`mosaic ${distant ? 'distant' : ''}`}
                    />
                    <div className="row">
                      <label className="check">
                        <input type="checkbox" checked={studs} onChange={(e) => setStuds(e.target.checked)} />
                        {t('mosaic.studs')}
                      </label>
                      <label className="check" title={t('mosaic.distantHint')}>
                        <input type="checkbox" checked={distant} onChange={(e) => setDistant(e.target.checked)} />
                        {t('mosaic.distant')}
                      </label>
                      <button
                        className="link"
                        onClick={() => mosaicRef.current && downloadCanvas(mosaicRef.current, `${active.trialName || t('mosaic.defaultFilename')}.png`)
                        }
                      >
                        {t('mosaic.download')}
                      </button>
                    </div>
                    {result.fixedOverflow.length > 0 ? (
                      <p className="error">
                        {t('mosaic.backgroundOverflow', {
                          colors: result.fixedOverflow.map((c) => colorName(c).toLowerCase()).join(` ${t('list.and')} `),
                        })}
                      </p>
                    ) : (
                      !result.feasible && (
                        <p className="error">{t('mosaic.infeasible')}</p>
                      )
                    )}
                  </div>
                </div>
                <div className="panel">
                  <h2>{t('panel.variants')}</h2>
                  <p className="hint">{t('variants.hint')}</p>
                  {deferredLab && (
                    <Variants
                      lab={deferredLab}
                      inventory={inventory}
                      base={active.settings}
                      onPick={(settings) => updateActive({ settings })}
                    />
                  )}
                </div>
              </section>

              <aside className="side no-print">
                <div className="panel">
                  <h2>{t('panel.save')}</h2>
                  <label className="field">
                    <span>{t('save.name')}</span>
                    <input value={active.trialName} onChange={(e) => updateActive({ trialName: e.target.value })} />
                  </label>
                  <div className="row">
                    {active.trialId && (
                      <button className="primary" onClick={() => save(false)} disabled={!!busy}>
                        {t('save.changes')}
                      </button>
                    )}
                    <button className={active.trialId ? '' : 'primary'} onClick={() => save(true)} disabled={!!busy}>
                      {t(active.trialId ? 'save.asNew' : 'save.design')}
                    </button>
                  </div>
                  <button className="block" onClick={() => setView('instructions')}>
                    {t('save.viewInstructions')}
                  </button>
                </div>
                <div className="panel">
                  <h2>{t('panel.parts')}</h2>
                  <PartsList counts={result.counts} inventory={inventory} onInventoryChange={setInventory} />
                </div>
                <div className="panel">
                  <h2>{t('panel.settings')}</h2>
                  <SettingsPanel
                    settings={active.settings}
                    maskState={active.maskState}
                    onChange={(settings) => updateActive({ settings })}
                  />
                </div>
              </aside>
            </>
          ) : (
            <section className="welcome">
              <h2>{t('welcome.title')}</h2>
              <p>{t('welcome.body')}</p>
              <button className="primary" onClick={() => fileInput.current?.click()}>
                {t('welcome.choose')}
              </button>
              {trials.length > 0 && (
                <p>
                  {t('welcome.or')}{' '}
                  <button className="link" onClick={() => setView('saved')}>
                    {t('welcome.openSaved')}
                  </button>
                </p>
              )}
            </section>
          )}
        </main>
      )}

      {view === 'instructions' && (
        <main className="page">
          {instructions ? (
            <Instructions
              key={instructions.title}
              title={instructions.title}
              indices={instructions.indices}
              inventory={inventory}
            />
          ) : (
            <p className="empty">{t('instructions.empty')}</p>
          )}
        </main>
      )}

      {view === 'saved' && (
        <main className="page">
          <h2>{t('saved.title')}</h2>
          <SavedTrials
            trials={trials}
            loading={trialsLoading}
            error={trialsError}
            onOpen={openTrial}
            onInstructions={(trial) => {
              setInstructionsFor({ title: trial.name, indices: decodeIndices(trial.indices) })
              setView('instructions')
            }}
            onRename={renameTrial}
            onDelete={deleteTrial}
          />
        </main>
      )}

      <footer className="disclaimer no-print">{t('app.disclaimer')}</footer>

      {busy && <div className="busy no-print">{busy}</div>}
      {toast && <div className="toast no-print">{toast}</div>}
      {dragOver && <div className="drop-hint no-print">{t('drop.hint')}</div>}
    </div>
  )
}
