import type { ReactNode } from 'react'
import { InfoIcon, Loader2Icon, RotateCcwIcon, TriangleAlertIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '../i18n/context.ts'
import type { MessageKey } from '../i18n/messages.ts'
import {
  BACKGROUND_PATTERNS,
  DEFAULT_SETTINGS,
  type BackgroundPattern,
  type MosaicSettings,
  type YellowMode,
} from '../lib/mosaic.ts'
import { PALETTE } from '../lib/palette.ts'
import { DITHER_METHODS, type DitherMethod } from '../lib/quantize.ts'
import { Swatch } from './Swatch.tsx'

export type MaskState = 'pending' | 'ready' | 'error'

interface Props {
  settings: MosaicSettings
  maskState: MaskState
  onChange: (settings: MosaicSettings) => void
}

type NumericKey = {
  [K in keyof MosaicSettings]: MosaicSettings[K] extends number ? K : never
}[keyof MosaicSettings]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <InfoIcon className="size-3.5 text-muted-foreground" aria-label={text} />
      </TooltipTrigger>
      <TooltipContent className="max-w-56">{text}</TooltipContent>
    </Tooltip>
  )
}

export function SettingsPanel({ settings, maskState, onChange }: Props) {
  const { t, colorName } = useI18n()
  const set = <K extends keyof MosaicSettings>(key: K, value: MosaicSettings[K]) => onChange({ ...settings, [key]: value })
  // A pattern in the background's own colour is invisible: taking the pattern colour
  // for the background swaps the two instead.
  const setBackground = (background: MosaicSettings['background']) => {
    if (background !== settings.patternColor) return set('background', background)
    const previous = settings.background
    const patternColor = previous !== 'none' ? previous : background === 'black' ? 'yellow' : 'black'
    onChange({ ...settings, background, patternColor })
  }

  const slider = (key: NumericKey, label: MessageKey, min: number, max: number, step: number, hint?: MessageKey) => (
    <div className="flex flex-col gap-2.5" onDoubleClick={() => set(key, DEFAULT_SETTINGS[key])}>
      <div className="flex items-center gap-1.5">
        <Label htmlFor={`s-${key}`}>{t(label)}</Label>
        {hint && <Hint text={t(hint)} />}
        <output className="ml-auto rounded bg-muted px-1.5 py-0.5 font-mono text-xs tabular-nums">
          {Number(settings[key].toFixed(2))}
        </output>
      </div>
      <Slider id={`s-${key}`} min={min} max={max} step={step} value={[settings[key]]} onValueChange={([v]) => set(key, v)} />
    </div>
  )

  const toggle = (key: 'autoLevels' | 'serpentine', label: MessageKey) => (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={`s-${key}`}>{t(label)}</Label>
      <Switch id={`s-${key}`} checked={settings[key]} onCheckedChange={(v) => set(key, v)} />
    </div>
  )

  return (
    <div className="flex flex-col gap-5">
      <Section title={t('settings.background')}>
        <div className="flex flex-col gap-2">
          <Label>{t('settings.backgroundColor')}</Label>
          <Select value={settings.background} onValueChange={(v) => setBackground(v as MosaicSettings['background'])}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PALETTE.map((c, i) => (
                <SelectItem key={c.id} value={c.id}>
                  <Swatch index={i} className="size-4 rounded-sm" />
                  {colorName(i)}
                </SelectItem>
              ))}
              <SelectItem value="none">{t('settings.backgroundKeep')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {settings.background !== 'none' && (
          <>
            <div className="flex flex-col gap-2">
              <Label>{t('settings.pattern')}</Label>
              <Select
                value={settings.backgroundPattern}
                onValueChange={(v) => set('backgroundPattern', v as BackgroundPattern)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BACKGROUND_PATTERNS.map((pattern) => (
                    <SelectItem key={pattern} value={pattern}>
                      {t(`pattern.${pattern}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {settings.backgroundPattern !== 'solid' && (
              <div className="flex flex-col gap-2">
                <Label>{t('settings.patternColor')}</Label>
                <Select
                  value={settings.patternColor}
                  onValueChange={(v) => set('patternColor', v as MosaicSettings['patternColor'])}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PALETTE.map((c, i) =>
                      c.id === settings.background ? null : (
                        <SelectItem key={c.id} value={c.id}>
                          <Swatch index={i} className="size-4 rounded-sm" />
                          {colorName(i)}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}
            {slider('maskThreshold', 'settings.maskThreshold', 0.2, 0.8, 0.01, 'settings.maskThresholdHint')}
            {maskState === 'pending' && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2Icon className="size-3.5 animate-spin" />
                {t('settings.maskPending')}
              </p>
            )}
            {maskState === 'error' && (
              <p className="flex items-center gap-2 text-xs text-destructive">
                <TriangleAlertIcon className="size-3.5" />
                {t('settings.maskError')}
              </p>
            )}
          </>
        )}
      </Section>

      <Separator />
      <Section title={t('settings.tone')}>
        {toggle('autoLevels', 'settings.autoLevels')}
        {slider('brightness', 'settings.brightness', -50, 50, 1)}
        {slider('contrast', 'settings.contrast', -50, 50, 1)}
        {slider('gamma', 'settings.gamma', 0.5, 2, 0.01, 'settings.gammaHint')}
        {slider('localContrast', 'settings.localContrast', 0, 1.5, 0.01, 'settings.localContrastHint')}
        {slider('sharpen', 'settings.sharpen', 0, 2, 0.01, 'settings.sharpenHint')}
      </Section>

      <Separator />
      <Section title={t('settings.dither')}>
        <div className="flex flex-col gap-2">
          <Label>{t('settings.ditherMethod')}</Label>
          <Select value={settings.dither} onValueChange={(v) => set('dither', v as DitherMethod)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DITHER_METHODS.map((method) => (
                <SelectItem key={method} value={method}>
                  {t(`dither.${method}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {settings.dither !== 'none' && slider('ditherStrength', 'settings.ditherStrength', 0, 1, 0.01)}
        {settings.dither !== 'none' && settings.dither !== 'bayer' && toggle('serpentine', 'settings.serpentine')}
        {slider('cleanup', 'settings.cleanup', 0, 2, 1, 'settings.cleanupHint')}
      </Section>

      <Separator />
      <Section title={t('settings.yellow')}>
        <div className="flex flex-col gap-2">
          <Label>{t('settings.yellowUse')}</Label>
          <Select value={settings.yellowMode} onValueChange={(v) => set('yellowMode', v as YellowMode)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tone">{t('settings.yellowTone')}</SelectItem>
              <SelectItem value="color">{t('settings.yellowColor')}</SelectItem>
              <SelectItem value="off">{t('settings.yellowOff')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {settings.yellowMode === 'tone' && slider('yellowAmount', 'settings.yellowAmount', 0, 1, 0.01)}
        {settings.yellowMode === 'color' && slider('saturation', 'settings.saturation', 0, 3, 0.01)}
      </Section>

      <Separator />
      <div className="flex flex-col gap-1.5">
        <Button variant="outline" onClick={() => onChange(DEFAULT_SETTINGS)}>
          <RotateCcwIcon />
          {t('settings.reset')}
        </Button>
        <p className="text-center text-xs text-muted-foreground">{t('settings.resetHint')}</p>
      </div>
    </div>
  )
}
