import { useMemo, useState } from 'react'
import { FolderOpenIcon, ListOrderedIcon, Loader2Icon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useConfirm } from '@/lib/confirm.ts'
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
  const confirm = useConfirm()
  const indices = useMemo(() => decodeIndices(trial.indices), [trial.indices])
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(trial.name)
  const date = new Date(trial.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })

  const remove = async () => {
    const ok = await confirm({
      title: t('saved.deleteTitle', { name: trial.name }),
      description: t('saved.deleteBody'),
      confirm: t('saved.delete'),
      cancel: t('confirm.cancel'),
      destructive: true,
    })
    if (ok) actions.onDelete(trial)
  }

  return (
    <Card className="group gap-0 py-0 transition-shadow hover:shadow-lg">
      <button className="overflow-hidden bg-muted p-3" onClick={() => actions.onOpen(trial)} aria-label={t('saved.open')}>
        <MosaicCanvas
          indices={indices}
          cell={4}
          studs={false}
          className="rounded-md shadow-sm transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </button>
      <CardContent className="flex items-start gap-2 py-3">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setEditing(false)
                if (name.trim() && name !== trial.name) actions.onRename(trial, name.trim())
              }}
            >
              <Input autoFocus className="h-7" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setEditing(false)} />
            </form>
          ) : (
            <h4 className="truncate font-medium" title={t('saved.renameHint')} onDoubleClick={() => setEditing(true)}>
              {trial.name}
            </h4>
          )}
          <p className="truncate text-xs text-muted-foreground">
            {trial.imageName} · {date}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Actions">
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <PencilIcon />
              {t('saved.rename')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={remove}>
              <Trash2Icon />
              {t('saved.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </CardContent>
      <CardFooter className="gap-2 border-t bg-muted/40 py-3">
        <Button size="sm" className="flex-1" onClick={() => actions.onOpen(trial)}>
          <FolderOpenIcon />
          {t('saved.open')}
        </Button>
        <Button size="sm" variant="outline" className="flex-1" onClick={() => actions.onInstructions(trial)}>
          <ListOrderedIcon />
          {t('saved.instructions')}
        </Button>
      </CardFooter>
    </Card>
  )
}

export function SavedTrials({ trials, loading, error, ...actions }: Props) {
  const { t } = useI18n()
  if (error) return <p className="text-destructive">{t('saved.loadError', { message: error })}</p>
  if (loading)
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" />
        {t('saved.loading')}
      </p>
    )
  if (!trials.length)
    return (
      <Card className="items-center py-16 text-center text-muted-foreground">
        <FolderOpenIcon className="size-10 opacity-40" />
        <p className="max-w-sm">{t('saved.empty')}</p>
      </Card>
    )
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-5">
      {trials.map((trial) => (
        <TrialCard key={trial.id} trial={trial} {...actions} />
      ))}
    </div>
  )
}
