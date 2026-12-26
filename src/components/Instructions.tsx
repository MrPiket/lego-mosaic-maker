import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/context.ts'
import { GRID, PALETTE, SECTION, SECTIONS_PER_SIDE, type Inventory } from '../lib/palette.ts'
import { PartsList } from './PartsList.tsx'

interface Props {
  title: string
  indices: Uint8Array
  /** Plates available, to warn before printing a mosaic that cannot be built. */
  inventory: Inventory
}

interface Step {
  number: number
  section: number
  /** Absolute rows [row0, row1) and columns [col0, col0 + SECTION) on the 48x48 plate. */
  row0: number
  row1: number
  col0: number
  counts: number[]
}

const ROW_OPTIONS = [1, 2, 4, 8, 16]

function buildSteps(indices: Uint8Array, rowsPerStep: number): Step[] {
  const steps: Step[] = []
  for (let section = 0; section < SECTIONS_PER_SIDE ** 2; section++) {
    const sr = Math.floor(section / SECTIONS_PER_SIDE)
    const sc = section % SECTIONS_PER_SIDE
    for (let r = 0; r < SECTION; r += rowsPerStep) {
      const row0 = sr * SECTION + r
      const row1 = row0 + rowsPerStep
      const col0 = sc * SECTION
      const counts = PALETTE.map(() => 0)
      for (let y = row0; y < row1; y++) for (let x = col0; x < col0 + SECTION; x++) counts[indices[y * GRID + x]]++
      steps.push({ number: steps.length + 1, section, row0, row1, col0, counts })
    }
  }
  return steps
}

/** Order in which studs get built, so "already built" is a single comparison. */
function buildOrder(step: Step, x: number, y: number, rowsPerStep: number): number {
  const section = Math.floor(y / SECTION) * SECTIONS_PER_SIDE + Math.floor(x / SECTION)
  const block = Math.floor((y % SECTION) / rowsPerStep)
  const current = step.section * (SECTION / rowsPerStep) + Math.floor((step.row0 % SECTION) / rowsPerStep)
  return section * (SECTION / rowsPerStep) + block - current
}

function StepGrid({ step, indices }: { step: Step; indices: Uint8Array }) {
  const { colorSymbol } = useI18n()
  const cell = 26
  const margin = 24
  const size = SECTION * cell
  const sectionRow0 = step.row0 - (step.row0 % SECTION)
  const cells = []
  for (let dy = 0; dy < SECTION; dy++) {
    const y = sectionRow0 + dy
    for (let dx = 0; dx < SECTION; dx++) {
      const x = step.col0 + dx
      const index = indices[y * GRID + x]
      const color = PALETTE[index]
      const px = margin + dx * cell
      const py = margin + dy * cell
      const key = `${dx}-${dy}`
      if (y < step.row0) {
        cells.push(<rect key={key} x={px} y={py} width={cell} height={cell} fill={color.hex} opacity={0.3} />)
      } else if (y < step.row1) {
        cells.push(
          <g key={key}>
            <rect x={px} y={py} width={cell} height={cell} fill={color.hex} />
            <text x={px + cell / 2} y={py + cell / 2 + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill={color.ink}>
              {colorSymbol(index)}
            </text>
          </g>,
        )
      } else {
        cells.push(<circle key={key} cx={px + cell / 2} cy={py + cell / 2} r={cell * 0.28} fill="none" stroke="#d5d8db" />)
      }
    }
  }
  const lines = []
  for (let k = 0; k <= SECTION; k++) {
    const strong = k % 4 === 0
    const pos = margin + k * cell
    const style = { stroke: strong ? '#555' : '#c4c7ca', strokeWidth: strong ? 1.4 : 0.6 }
    lines.push(<line key={`v${k}`} x1={pos} y1={margin} x2={pos} y2={margin + size} {...style} />)
    lines.push(<line key={`h${k}`} x1={margin} y1={pos} x2={margin + size} y2={pos} {...style} />)
  }
  const labels = []
  for (let k = 0; k < SECTION; k++) {
    const y = sectionRow0 + k
    const active = y >= step.row0 && y < step.row1
    labels.push(
      <text key={`c${k}`} x={margin + k * cell + cell / 2} y={margin - 8} textAnchor="middle" fontSize={10} fill="#666">
        {step.col0 + k + 1}
      </text>,
      <text
        key={`r${k}`}
        x={margin - 5}
        y={margin + k * cell + cell / 2 + 3.5}
        textAnchor="end"
        fontSize={10}
        fontWeight={active ? 700 : 400}
        fill={active ? '#c0392b' : '#666'}
      >
        {y + 1}
      </text>,
    )
  }
  const hy = margin + (step.row0 - sectionRow0) * cell
  return (
    <svg className="step-grid" viewBox={`0 0 ${margin + size + 2} ${margin + size + 2}`}>
      <rect x={margin} y={margin} width={size} height={size} fill="#fff" />
      {cells}
      {lines}
      <rect x={margin} y={hy} width={size} height={(step.row1 - step.row0) * cell} fill="none" stroke="#c0392b" strokeWidth={3} />
      {labels}
    </svg>
  )
}

/** Whole plate: built so far in colour, current step outlined, rest empty. */
function PlateMap({ step, indices, rowsPerStep }: { step: Step; indices: Uint8Array; rowsPerStep: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const cell = 3
    const dpr = window.devicePixelRatio || 1
    canvas.width = GRID * cell * dpr
    canvas.height = GRID * cell * dpr
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#eef0f2'
    ctx.fillRect(0, 0, GRID * cell, GRID * cell)
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (buildOrder(step, x, y, rowsPerStep) > 0) continue
        ctx.fillStyle = PALETTE[indices[y * GRID + x]].hex
        ctx.fillRect(x * cell, y * cell, cell, cell)
      }
    }
    ctx.strokeStyle = '#888'
    ctx.lineWidth = 1
    for (let k = 1; k < SECTIONS_PER_SIDE; k++) {
      const p = k * SECTION * cell + 0.5
      ctx.beginPath()
      ctx.moveTo(p, 0)
      ctx.lineTo(p, GRID * cell)
      ctx.moveTo(0, p)
      ctx.lineTo(GRID * cell, p)
      ctx.stroke()
    }
    ctx.strokeStyle = '#e74c3c'
    ctx.lineWidth = 2
    ctx.strokeRect(step.col0 * cell, step.row0 * cell, SECTION * cell, (step.row1 - step.row0) * cell)
  }, [step, indices, rowsPerStep])
  return <canvas ref={ref} className="plate-map" />
}

function StepCard({ step, total, indices, rowsPerStep }: { step: Step; total: number; indices: Uint8Array; rowsPerStep: number }) {
  const { t, colorName, colorSymbol } = useI18n()
  const rows =
    step.row1 - step.row0 === 1
      ? t('instructions.row', { row: step.row0 + 1 })
      : t('instructions.rows', { from: step.row0 + 1, to: step.row1 })
  return (
    <section className="step-card">
      <header>
        <h3>
          {t('instructions.step', { number: step.number })} <small>{t('instructions.of', { total })}</small>
        </h3>
        <p>{t('instructions.stepMeta', { section: step.section + 1, rows, from: step.col0 + 1, to: step.col0 + SECTION })}</p>
      </header>
      <div className="step-body">
        <StepGrid step={step} indices={indices} />
        <aside>
          <PlateMap step={step} indices={indices} rowsPerStep={rowsPerStep} />
          <ul className="step-parts">
            {PALETTE.map((c, i) =>
              step.counts[i] ? (
                <li key={c.id}>
                  <span className="swatch" style={{ background: c.hex, color: c.ink }}>
                    {colorSymbol(i)}
                  </span>
                  {step.counts[i]} × {colorName(i)}
                </li>
              ) : null,
            )}
          </ul>
        </aside>
      </div>
    </section>
  )
}

function Overview({ indices }: { indices: Uint8Array }) {
  const { colorSymbol } = useI18n()
  const cell = 14
  const size = GRID * cell
  return (
    <svg className="overview" viewBox={`0 0 ${size} ${size}`}>
      {Array.from(indices, (c, i) => {
        const color = PALETTE[c]
        const x = (i % GRID) * cell
        const y = Math.floor(i / GRID) * cell
        return (
          <g key={i}>
            <rect x={x} y={y} width={cell} height={cell} fill={color.hex} stroke="rgba(0,0,0,0.12)" strokeWidth={0.5} />
            <text x={x + cell / 2} y={y + cell / 2 + 3} textAnchor="middle" fontSize={8} fill={color.ink} opacity={0.7}>
              {colorSymbol(c)}
            </text>
          </g>
        )
      })}
      {Array.from({ length: SECTIONS_PER_SIDE ** 2 }, (_, s) => {
        const x = (s % SECTIONS_PER_SIDE) * SECTION * cell
        const y = Math.floor(s / SECTIONS_PER_SIDE) * SECTION * cell
        return (
          <g key={`s${s}`}>
            <rect x={x} y={y} width={SECTION * cell} height={SECTION * cell} fill="none" stroke="#e74c3c" strokeWidth={2} />
            <circle cx={x + 18} cy={y + 18} r={13} fill="#e74c3c" />
            <text x={x + 18} y={y + 23} textAnchor="middle" fontSize={15} fontWeight={700} fill="#fff">
              {s + 1}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function Instructions({ title, indices, inventory }: Props) {
  const { t, confirmShortage } = useI18n()
  const [rowsPerStep, setRowsPerStep] = useState(4)
  const [mode, setMode] = useState<'step' | 'all'>('step')
  const [current, setCurrent] = useState(0)
  const steps = useMemo(() => buildSteps(indices, rowsPerStep), [indices, rowsPerStep])
  const counts = useMemo(() => PALETTE.map((_, c) => indices.filter((i) => i === c).length), [indices])
  const step = steps[Math.min(current, steps.length - 1)]

  useEffect(() => {
    if (mode !== 'step') return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowRight') setCurrent((c) => Math.min(steps.length - 1, c + 1))
      if (e.key === 'ArrowLeft') setCurrent((c) => Math.max(0, c - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, steps.length])

  const print = () => {
    if (!confirmShortage(counts, inventory, 'print')) return
    setMode('all')
    // Let React render every step before the print dialog snapshots the page.
    setTimeout(() => window.print(), 300)
  }

  return (
    <div className="instructions">
      <div className="toolbar no-print">
        <div className="segmented">
          <button className={mode === 'step' ? 'active' : ''} onClick={() => setMode('step')}>
            {t('instructions.stepByStep')}
          </button>
          <button className={mode === 'all' ? 'active' : ''} onClick={() => setMode('all')}>
            {t('instructions.allPages')}
          </button>
        </div>
        <label className="inline">
          {t('instructions.rowsPerStep')}
          <select
            value={rowsPerStep}
            onChange={(e) => {
              const next = Number(e.target.value)
              // Stay on the same part of the plate when the granularity changes.
              setCurrent(Math.floor((step.section * SECTION + (step.row0 % SECTION)) / next))
              setRowsPerStep(next)
            }}
          >
            {ROW_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={print}>
          {t('instructions.print')}
        </button>
      </div>

      {mode === 'step' ? (
        <>
          <div className="stepper no-print">
            <button onClick={() => setCurrent(Math.max(0, current - 1))} disabled={current === 0}>
              {t('instructions.prev')}
            </button>
            <input
              type="range"
              min={0}
              max={steps.length - 1}
              value={Math.min(current, steps.length - 1)}
              onChange={(e) => setCurrent(Number(e.target.value))}
            />
            <button onClick={() => setCurrent(Math.min(steps.length - 1, current + 1))} disabled={current >= steps.length - 1}>
              {t('instructions.next')}
            </button>
          </div>
          <StepCard step={step} total={steps.length} indices={indices} rowsPerStep={rowsPerStep} />
          <p className="hint no-print">{t('instructions.keysHint')}</p>
        </>
      ) : (
        <div className="print-area">
          <section className="cover">
            <h2>{title}</h2>
            <p>{t('instructions.cover', { steps: steps.length })}</p>
            <div className="cover-body">
              <Overview indices={indices} />
              <PartsList counts={counts} />
            </div>
          </section>
          {steps.map((s) => (
            <StepCard key={s.number} step={s} total={steps.length} indices={indices} rowsPerStep={rowsPerStep} />
          ))}
        </div>
      )}
    </div>
  )
}
