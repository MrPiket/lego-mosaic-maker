import { useI18n } from '../i18n/context.ts'
import type { MessageKey } from '../i18n/messages.ts'
import { DEFAULT_SETTINGS, type MosaicSettings, type YellowMode } from '../lib/mosaic.ts'
import { PALETTE } from '../lib/palette.ts'
import { DITHER_METHODS, type DitherMethod } from '../lib/quantize.ts'

export type MaskState = 'pending' | 'ready' | 'error'

interface Props {
  settings: MosaicSettings
  maskState: MaskState
  onChange: (settings: MosaicSettings) => void
}

type NumericKey = {
  [K in keyof MosaicSettings]: MosaicSettings[K] extends number ? K : never
}[keyof MosaicSettings]

export function SettingsPanel({ settings, maskState, onChange }: Props) {
  const { t, colorName } = useI18n()
  const set = <K extends keyof MosaicSettings>(key: K, value: MosaicSettings[K]) => onChange({ ...settings, [key]: value })

  const slider = (key: NumericKey, label: MessageKey, min: number, max: number, step: number, hint?: MessageKey) => (
    <label className="field" title={hint && t(hint)}>
      <span>
        {t(label)} <output>{Number(settings[key].toFixed(2))}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={settings[key]}
        onChange={(e) => set(key, Number(e.target.value))}
        onDoubleClick={() => set(key, DEFAULT_SETTINGS[key])}
      />
    </label>
  )

  return (
    <div className="settings">
      <h3>{t('settings.background')}</h3>
      <label className="field">
        <span>{t('settings.backgroundColor')}</span>
        <select value={settings.background} onChange={(e) => set('background', e.target.value as MosaicSettings['background'])}>
          {PALETTE.map((c, i) => (
            <option key={c.id} value={c.id}>
              {colorName(i)}
            </option>
          ))}
          <option value="none">{t('settings.backgroundKeep')}</option>
        </select>
      </label>
      {settings.background !== 'none' && (
        <>
          {slider('maskThreshold', 'settings.maskThreshold', 0.2, 0.8, 0.01, 'settings.maskThresholdHint')}
          {maskState === 'pending' && <p className="hint">{t('settings.maskPending')}</p>}
          {maskState === 'error' && <p className="error">{t('settings.maskError')}</p>}
        </>
      )}

      <h3>{t('settings.tone')}</h3>
      <label className="check">
        <input type="checkbox" checked={settings.autoLevels} onChange={(e) => set('autoLevels', e.target.checked)} />
        {t('settings.autoLevels')}
      </label>
      {slider('brightness', 'settings.brightness', -50, 50, 1)}
      {slider('contrast', 'settings.contrast', -50, 50, 1)}
      {slider('gamma', 'settings.gamma', 0.5, 2, 0.01, 'settings.gammaHint')}
      {slider('localContrast', 'settings.localContrast', 0, 1.5, 0.01, 'settings.localContrastHint')}
      {slider('sharpen', 'settings.sharpen', 0, 2, 0.01, 'settings.sharpenHint')}

      <h3>{t('settings.dither')}</h3>
      <label className="field">
        <span>{t('settings.ditherMethod')}</span>
        <select value={settings.dither} onChange={(e) => set('dither', e.target.value as DitherMethod)}>
          {DITHER_METHODS.map((method) => (
            <option key={method} value={method}>
              {t(`dither.${method}`)}
            </option>
          ))}
        </select>
      </label>
      {settings.dither !== 'none' && slider('ditherStrength', 'settings.ditherStrength', 0, 1, 0.01)}
      {settings.dither !== 'none' && settings.dither !== 'bayer' && (
        <label className="check">
          <input type="checkbox" checked={settings.serpentine} onChange={(e) => set('serpentine', e.target.checked)} />
          {t('settings.serpentine')}
        </label>
      )}
      {slider('cleanup', 'settings.cleanup', 0, 2, 1, 'settings.cleanupHint')}

      <h3>{t('settings.yellow')}</h3>
      <label className="field">
        <span>{t('settings.yellowUse')}</span>
        <select value={settings.yellowMode} onChange={(e) => set('yellowMode', e.target.value as YellowMode)}>
          <option value="tone">{t('settings.yellowTone')}</option>
          <option value="color">{t('settings.yellowColor')}</option>
          <option value="off">{t('settings.yellowOff')}</option>
        </select>
      </label>
      {settings.yellowMode === 'tone' && slider('yellowAmount', 'settings.yellowAmount', 0, 1, 0.01)}
      {settings.yellowMode === 'color' && slider('saturation', 'settings.saturation', 0, 3, 0.01)}

      <button className="link" onClick={() => onChange(DEFAULT_SETTINGS)}>
        {t('settings.reset')}
      </button>
      <p className="hint">{t('settings.resetHint')}</p>
    </div>
  )
}
