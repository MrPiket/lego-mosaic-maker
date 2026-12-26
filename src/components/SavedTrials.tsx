import { useMemo, useState } from 'react'
import { useI18n } from '../i18n/context.ts'
import type { Trial } from '../lib/api.ts'
import { decodeIndices } from '../lib/browser.ts'
import { MosaicCanvas } from './MosaicCanvas.tsx'

interface Props {
  trials: Trial[]
  loading: boolean
  error: string | null
  onOpen: (trial: Trial) => void
  onInstructions: (trial: Trial) => void
  onRename: (trial: Trial, name: string) => void
  onDelete: (trial: Trial) => void
}

function TrialCard({ trial, ...actions }: { trial: Trial } & Omit<Props, 'trials' | 'loading' | 'error'>) {
  const { t, locale } = useI18n()
  const indices = useMemo(() => decodeIndices(trial.indices), [trial.indices])
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(trial.name)
  const date = new Date(trial.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <article className="trial-card">
      <MosaicCanvas indices={indices} cell={4} studs={false} onClick={() => actions.onOpen(trial)} className="clickable" />
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setEditing(false)
            if (name.trim() && name !== trial.name) actions.onRename(trial, name.trim())
          }}
        >
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setEditing(false)} />
        </form>
      ) : (
        <h4 title={t('saved.renameHint')} onDoubleClick={() => setEditing(true)}>
          {trial.name}
        </h4>
      )}
      <p className="meta">
        {trial.imageName} · {date}
      </p>
      <div className="actions">
        <button onClick={() => actions.onOpen(trial)}>{t('saved.open')}</button>
        <button onClick={() => actions.onInstructions(trial)}>{t('saved.instructions')}</button>
        <button onClick={() => setEditing(true)}>{t('saved.rename')}</button>
        <button
          className="danger"
          onClick={() => {
            if (confirm(t('saved.confirmDelete', { name: trial.name }))) actions.onDelete(trial)
          }}
        >
          {t('saved.delete')}
        </button>
      </div>
    </article>
  )
}

export function SavedTrials({ trials, loading, error, ...actions }: Props) {
  const { t } = useI18n()
  if (error) return <p className="error">{t('saved.loadError', { message: error })}</p>
  if (loading) return <p className="hint">{t('saved.loading')}</p>
  if (!trials.length) return <p className="empty">{t('saved.empty')}</p>
  return (
    <div className="trial-grid">
      {trials.map((trial) => (
        <TrialCard key={trial.id} trial={trial} {...actions} />
      ))}
    </div>
  )
}
