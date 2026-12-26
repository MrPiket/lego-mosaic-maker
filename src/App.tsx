import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckIcon,
  DownloadIcon,
  ImagePlusIcon,
  ListOrderedIcon,
  Loader2Icon,
  MonitorIcon,
  MoonIcon,
  SaveIcon,
  SunIcon,
  TriangleAlertIcon,
  UploadIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import logo from '@/assets/logo.svg'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useConfirm } from '@/lib/confirm.ts'
import { THEMES, useTheme, type Theme } from '@/lib/theme.ts'
import { cn } from '@/lib/utils'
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

// crypto.randomUUID only exists in secure contexts, and the LAN deploy is plain HTTP
let keySeq = 0
const nextKey = () => `item-${++keySeq}`

const THEME_ICONS: Record<Theme, typeof SunIcon> = { light: SunIcon, dark: MoonIcon, system: MonitorIcon }

function ThemeMenu() {
  const { t } = useI18n()
  const { theme, resolved, setTheme } = useTheme()
  const Icon = resolved === 'dark' ? MoonIcon : SunIcon
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('theme.toggle')}>
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          {THEMES.map((option) => {
            const OptionIcon = THEME_ICONS[option]
            return (
              <DropdownMenuRadioItem key={option} value={option}>
                <OptionIcon />
                {t(`theme.${option}`)}
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function App() {
  const { t, lang, setLang, colorName, shortageDialog } = useI18n()
  const confirm = useConfirm()
  const [items, setItems] = useState<WorkItem[]>([])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [view, setView] = useState<View>('editor')
  const [inventory, setInventory] = useState<Inventory>(loadInventory)
  const [trials, setTrials] = useState<Trial[]>([])
  const [trialsLoading, setTrialsLoading] = useState(true)
  const [trialsError, setTrialsError] = useState<string | null>(null)
  const [instructionsFor, setInstructionsFor] = useState<{ title: string; indices: Uint8Array } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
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
          key: nextKey(),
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
        toast.error(t('toast.openFailed', { name: file.name }))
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
    const dialog = shortageDialog(result.counts, inventory, 'save')
    if (dialog && !(await confirm(dialog))) return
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
      toast.success(t(asNew || !active.trialId ? 'toast.designSaved' : 'toast.changesSaved'))
      refreshTrials()
    } catch (err) {
      toast.error(t('toast.saveError', { message: (err as Error).message }))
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
        key: nextKey(),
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
      toast.error((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const deleteTrial = async (trial: Trial) => {
    try {
      await api.deleteTrial(trial.id)
      setItems((list) => list.map((i) => (i.trialId === trial.id ? { ...i, trialId: undefined } : i)))
      toast.success(t('toast.designDeleted'))
      refreshTrials()
    } catch (err) {
      toast.error(t('toast.deleteError', { message: (err as Error).message }))
    }
  }

  const renameTrial = async (trial: Trial, name: string) => {
    try {
      await api.updateTrial(trial.id, { name })
      setItems((list) => list.map((i) => (i.trialId === trial.id ? { ...i, trialName: name } : i)))
      refreshTrials()
    } catch (err) {
      toast.error(t('toast.renameError', { message: (err as Error).message }))
    }
  }

  const instructions =
    instructionsFor ?? (active && result ? { title: active.trialName || active.name, indices: result.indices } : null)


  const openPicker = () => fileInput.current?.click()

  return (
    <div
      className="flex min-h-screen flex-col"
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

      <header className="no-print sticky top-0 z-40 border-b bg-background/80 backdrop-blur-lg">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img src={logo} alt="" className="size-9 drop-shadow-sm" />
            <div className="hidden leading-tight sm:block">
              <h1 className="flex items-center gap-2 font-semibold tracking-tight">
                {t('app.title')}
                <Badge variant="secondary" className="font-mono">
                  40179
                </Badge>
              </h1>
              <p className="text-xs text-muted-foreground">{t('app.tagline')}</p>
            </div>
          </div>

          <Tabs
            className="ml-auto"
            value={view}
            onValueChange={(v) => {
              if (v === 'instructions') setInstructionsFor(null)
              setView(v as View)
            }}
          >
            <TabsList>
              <TabsTrigger value="editor">{t('tab.editor')}</TabsTrigger>
              <TabsTrigger value="instructions" disabled={!active}>
                {t('tab.instructions')}
              </TabsTrigger>
              <TabsTrigger value="saved">
                {t('tab.saved')}
                <Badge variant="outline" className="h-4 min-w-4 px-1 text-[10px] tabular-nums">
                  {trials.length}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={lang}
            onValueChange={(v) => v && setLang(v as typeof lang)}
            aria-label="Language"
          >
            {LANGS.map((l) => (
              <ToggleGroupItem key={l} value={l} title={t(`lang.${l}`)} className="px-2.5 font-mono text-xs data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                {l.toUpperCase()}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ThemeMenu />
        </div>
      </header>

      {view === 'editor' && (
        <main className="grid flex-1 items-start gap-5 p-4 sm:p-6 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_360px]">
          <Card size="sm" className="no-print lg:sticky lg:top-22">
            <CardHeader>
              <CardTitle>{t('work.title')}</CardTitle>
              <CardDescription>{t('upload.hint')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Button className="w-full" onClick={openPicker}>
                <UploadIcon />
                {t('upload.button')}
              </Button>
              {items.length > 0 ? (
                <ul className="flex flex-col gap-1">
                  {items.map((item) => (
                    <li key={item.key} className="group relative">
                      <button
                        onClick={() => setActiveKey(item.key)}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-lg p-1.5 pr-8 text-left transition-colors hover:bg-muted',
                          item.key === activeKey && 'bg-accent ring-1 ring-primary/60',
                        )}
                      >
                        <img src={item.url} alt="" className="size-10 shrink-0 rounded-md object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.trialName || item.name}</span>
                          {item.trialId && (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <CheckIcon className="size-3" />
                              {t('work.saved')}
                            </span>
                          )}
                        </span>
                      </button>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="absolute top-1/2 right-1.5 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                            onClick={() => closeItem(item.key)}
                            aria-label={t('work.close')}
                          >
                            <XIcon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('work.close')}</TooltipContent>
                      </Tooltip>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-center text-xs text-muted-foreground">{t('work.empty')}</p>
              )}
            </CardContent>
          </Card>

          {active && lab && result ? (
            <>
              <section className="flex min-w-0 flex-col gap-5">
                <div className="grid gap-5 md:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('panel.crop')}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CropEditor
                        img={active.img}
                        crop={active.crop}
                        onChange={(crop) => updateActive({ crop, cropTouched: true })}
                      />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('panel.mosaic')}</CardTitle>
                      <CardAction>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon-sm"
                              aria-label={t('mosaic.download')}
                              onClick={() =>
                                mosaicRef.current &&
                                downloadCanvas(mosaicRef.current, `${active.trialName || t('mosaic.defaultFilename')}.png`)
                              }
                            >
                              <DownloadIcon />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t('mosaic.download')}</TooltipContent>
                        </Tooltip>
                      </CardAction>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <MosaicCanvas
                        ref={mosaicRef}
                        indices={result.indices}
                        cell={9}
                        studs={studs}
                        className={cn('rounded-md shadow-md', distant && 'distant')}
                      />
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <div className="flex items-center gap-2">
                          <Switch id="studs" checked={studs} onCheckedChange={setStuds} />
                          <Label htmlFor="studs">{t('mosaic.studs')}</Label>
                        </div>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="flex items-center gap-2">
                              <Switch id="distant" checked={distant} onCheckedChange={setDistant} />
                              <Label htmlFor="distant">{t('mosaic.distant')}</Label>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>{t('mosaic.distantHint')}</TooltipContent>
                        </Tooltip>
                      </div>
                      {(result.fixedOverflow.length > 0 || !result.feasible) && (
                        <div className="flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                          <p>
                            {result.fixedOverflow.length > 0
                              ? t('mosaic.backgroundOverflow', {
                                  colors: result.fixedOverflow
                                    .map((c) => colorName(c).toLowerCase())
                                    .join(` ${t('list.and')} `),
                                })
                              : t('mosaic.infeasible')}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('panel.variants')}</CardTitle>
                    <CardDescription>{t('variants.hint')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {deferredLab && (
                      <Variants
                        lab={deferredLab}
                        inventory={inventory}
                        base={active.settings}
                        onPick={(settings) => updateActive({ settings })}
                      />
                    )}
                  </CardContent>
                </Card>
              </section>

              <aside className="no-print flex flex-col gap-5 lg:col-span-2 xl:col-span-1">
                <Card>
                  <CardHeader>
                    <CardTitle>{t('panel.save')}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="design-name">{t('save.name')}</Label>
                      <Input
                        id="design-name"
                        value={active.trialName}
                        onChange={(e) => updateActive({ trialName: e.target.value })}
                      />
                    </div>
                    <div className="flex gap-2">
                      {active.trialId && (
                        <Button className="flex-1" onClick={() => save(false)} disabled={!!busy}>
                          <SaveIcon />
                          {t('save.changes')}
                        </Button>
                      )}
                      <Button
                        className="flex-1"
                        variant={active.trialId ? 'outline' : 'default'}
                        onClick={() => save(true)}
                        disabled={!!busy}
                      >
                        {!active.trialId && <SaveIcon />}
                        {t(active.trialId ? 'save.asNew' : 'save.design')}
                      </Button>
                    </div>
                  </CardContent>
                  <CardFooter className="border-t">
                    <Button variant="secondary" className="w-full" onClick={() => setView('instructions')}>
                      <ListOrderedIcon />
                      {t('save.viewInstructions')}
                    </Button>
                  </CardFooter>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('panel.parts')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <PartsList counts={result.counts} inventory={inventory} onInventoryChange={setInventory} />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('panel.settings')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SettingsPanel
                      settings={active.settings}
                      maskState={active.maskState}
                      onChange={(settings) => updateActive({ settings })}
                    />
                  </CardContent>
                </Card>
              </aside>
            </>
          ) : (
            <Card className="items-center gap-6 px-6 py-16 text-center xl:col-span-2">
              <div>
                <img src={logo} alt="" className="size-24 drop-shadow-lg" />
              </div>
              <div className="flex max-w-lg flex-col gap-3">
                <h2 className="text-2xl font-semibold tracking-tight">{t('welcome.title')}</h2>
                <p className="text-muted-foreground">{t('welcome.body')}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" onClick={openPicker}>
                  <ImagePlusIcon />
                  {t('welcome.choose')}
                </Button>
                {trials.length > 0 && (
                  <Button size="lg" variant="outline" onClick={() => setView('saved')}>
                    {t('welcome.openSaved')}
                  </Button>
                )}
              </div>
            </Card>
          )}
        </main>
      )}

      {view === 'instructions' && (
        <main className="flex-1 p-4 sm:p-6">
          {instructions ? (
            <Instructions
              key={instructions.title}
              title={instructions.title}
              indices={instructions.indices}
              inventory={inventory}
            />
          ) : (
            <p className="py-16 text-center text-muted-foreground">{t('instructions.empty')}</p>
          )}
        </main>
      )}

      {view === 'saved' && (
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <h2 className="mb-5 text-2xl font-semibold tracking-tight">{t('saved.title')}</h2>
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

      <footer className="no-print mx-auto max-w-3xl px-4 pt-4 pb-8 text-center text-xs text-muted-foreground">
        {t('app.disclaimer')}
      </footer>

      {busy && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-xl bg-popover px-5 py-3 text-sm shadow-xl ring-1 ring-foreground/10">
            <Loader2Icon className="size-4 animate-spin" />
            {busy}
          </div>
        </div>
      )}
      {dragOver && (
        <div className="no-print pointer-events-none fixed inset-3 z-50 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-primary/10 text-lg font-medium backdrop-blur-sm">
          <ImagePlusIcon className="size-10" />
          {t('drop.hint')}
        </div>
      )}
    </div>
  )
}
