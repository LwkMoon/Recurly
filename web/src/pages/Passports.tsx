import { useRef, useState, type ChangeEvent } from 'react'
import { Icon } from '../components/Icon'
import { Button, Chip, ErrorState, PageHeader, PageSkeleton, Segmented, TextArea, useToast } from '../components/ui'
import { download } from '../lib/api'
import { fmtDate, fmtMoney, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useAnalyzeCsv, useCreateSubscription, useImportPassports, useSettings, useSubscriptions } from '../lib/queries'
import type { CsvAnalysis, ImportResult } from '../lib/types'

type Mode = 'skip' | 'replace' | 'copy'

interface Picked {
  file: string
  passports: unknown[]
  problem: string | null
}

function extract(text: string): unknown[] {
  const v = JSON.parse(text)
  if (Array.isArray(v)) return v
  if (v && typeof v === 'object' && Array.isArray((v as { passports?: unknown[] }).passports)) return (v as { passports: unknown[] }).passports
  return [v]
}

const nameOf = (p: unknown) => (p && typeof p === 'object' && typeof (p as { name?: unknown }).name === 'string' ? (p as { name: string }).name : 'Unnamed')

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'subscription'

const MODE_HELP: Record<Mode, string> = {
  skip: 'A subscription with the same name and start date is left alone.',
  replace: 'A subscription with the same name and start date is overwritten by the file, history included.',
  copy: 'Everything is added as new, even if the name already exists.',
}

export default function Passports() {
  useDocumentTitle('Passports')
  const toast = useToast()
  const subs = useSubscriptions()
  const settings = useSettings()
  const importer = useImportPassports()
  const analyze = useAnalyzeCsv()
  const create = useCreateSubscription()
  const fileRef = useRef<HTMLInputElement>(null)
  const csvRef = useRef<HTMLInputElement>(null)

  const [picked, setPicked] = useState<Picked[]>([])
  const [mode, setMode] = useState<Mode>('skip')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [csvText, setCsvText] = useState('')
  const [csv, setCsv] = useState<CsvAnalysis | null>(null)
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [adding, setAdding] = useState(false)

  if (subs.isLoading) return <PageSkeleton rows={4} />
  if (subs.error || !subs.data) return <ErrorState error={subs.error} onRetry={() => subs.refetch()} />
  const list = subs.data.subscriptions
  const total = picked.reduce((n, p) => n + p.passports.length, 0)

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    setResult(null)
    const next: Picked[] = []
    for (const f of files) {
      try {
        next.push({ file: f.name, passports: extract(await f.text()), problem: null })
      } catch {
        next.push({ file: f.name, passports: [], problem: 'This is not valid JSON.' })
      }
    }
    setPicked(next)
  }

  async function runImport() {
    try {
      const res = await importer.mutateAsync({ passports: picked.flatMap((p) => p.passports), mode })
      setResult(res)
      setPicked([])
      const n = res.imported.length + res.replaced.length
      toast(n ? `${plural(n, 'passport')} imported.` : 'Nothing was imported.', n ? 'ok' : 'error')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The import failed.', 'error')
    }
  }

  async function exportFile(path: string, filename: string) {
    try {
      await download(path, filename)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The download failed.', 'error')
    }
  }

  async function runAnalyze(text: string) {
    try {
      const res = await analyze.mutateAsync(text)
      setCsv(res)
      setChosen(new Set(res.candidates.map((c, i) => (c.confidence === 'high' ? i : -1)).filter((i) => i >= 0)))
    } catch (e) {
      setCsv(null)
      toast(e instanceof Error ? e.message : 'That file could not be read.', 'error')
    }
  }

  async function onCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const text = await f.text()
    setCsvText(text)
    await runAnalyze(text)
  }

  async function addChosen() {
    if (!csv) return
    setAdding(true)
    let added = 0
    try {
      for (const i of [...chosen].sort((a, b) => a - b)) {
        const c = csv.candidates[i]
        await create.mutateAsync({
          name: c.name,
          price: c.price,
          currency: settings.data?.display_currency ?? 'USD',
          interval_every: c.interval_every,
          interval_unit: c.interval_unit,
          started: c.first_seen,
          trial_ends: null,
          category: '',
          payment_method: '',
          manage_url: '',
          reason: '',
          intended_outcome: '',
          intended_until: null,
          cancellation_difficulty: 'easy',
          value_rating: null,
          important_content: [],
          dependents: [],
        })
        added++
      }
      toast(`${plural(added, 'subscription')} added. Open each one and write down why you have it.`)
      setCsv(null)
      setCsvText('')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Adding stopped part way.', 'error')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="passports">
      <PageHeader title="Passports" lede="A passport is one subscription and everything you recorded about it, as a plain JSON file. Your records are yours to take elsewhere." />

      <section className="block" aria-labelledby="ex-title">
        <div className="block__head">
          <h2 id="ex-title">Export</h2>
          <button type="button" className="linkish" onClick={() => exportFile('/passport/schema', 'passport.v1.schema.json')}>
            Download the schema
          </button>
        </div>
        {list.length === 0 ? (
          <p className="muted">Nothing to export yet.</p>
        ) : (
          <>
            <div className="export__all">
              <Button variant="primary" icon="download" onClick={() => exportFile('/passport/export.zip', 'recurly-passports.zip')}>
                Everything, as a zip
              </Button>
              <Button icon="download" onClick={() => exportFile('/passport/export', 'recurly-passports.json')}>
                One JSON file
              </Button>
            </div>
            <details className="export__each">
              <summary>Export one at a time</summary>
              <ul className="rows export__list">
              {list.map((s) => (
                <li key={s.id} className="export__row">
                  <span className="row__main">
                    <span className="row__name">{s.name}</span>
                    <span className="row__sub faint">
                      {fmtMoney(s.price, s.currency)} {s.cycle_label}
                    </span>
                  </span>
                  <Button size="sm" variant="ghost" icon="download" onClick={() => exportFile(`/passport/${s.id}`, `${slug(s.name)}.passport.json`)}>
                    Passport
                  </Button>
                </li>
              ))}
              </ul>
            </details>
          </>
        )}
      </section>

      <section className="block" aria-labelledby="im-title">
        <div className="block__head">
          <h2 id="im-title">Import</h2>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" multiple hidden onChange={onFiles} />
        <button type="button" className="drop" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={22} />
          <span>Choose passport files</span>
          <small>One or more .json files. Nothing leaves your instance.</small>
        </button>

        {picked.length > 0 && (
          <div className="import__review">
            <ul className="rows">
              {picked.map((p, i) => (
                <li key={i} className="import__file">
                  <span className="row__name">{p.file}</span>
                  {p.problem ? <Chip tone="alert" icon="alert">{p.problem}</Chip> : <span className="faint">{p.passports.map(nameOf).join(', ')}</span>}
                </li>
              ))}
            </ul>
            <div className="import__mode">
              <Segmented label="If it already exists" value={mode} onChange={setMode} options={[{ value: 'skip', label: 'Skip it' }, { value: 'replace', label: 'Replace it' }, { value: 'copy', label: 'Add a copy' }]} />
              <p className="faint small">{MODE_HELP[mode]}</p>
            </div>
            <div className="import__go">
              <Button variant="primary" loading={importer.isPending} disabled={total === 0} onClick={runImport}>
                Import {plural(total, 'passport')}
              </Button>
              <Button variant="ghost" onClick={() => setPicked([])}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {result && (
          <div className="result" role="status">
            <p>
              <strong>{result.imported.length}</strong> added, <strong>{result.replaced.length}</strong> replaced, <strong>{result.skipped.length}</strong> skipped
              {result.errors.length > 0 && <>, <strong className="warn">{result.errors.length}</strong> failed</>}.
            </p>
            {result.skipped.length > 0 && (
              <ul className="plain small faint">
                {result.skipped.map((s) => (
                  <li key={s.index}>{s.name}: {s.reason}</li>
                ))}
              </ul>
            )}
            {result.errors.length > 0 && (
              <ul className="plain small">
                {result.errors.map((er) => (
                  <li key={er.index} className="warn">
                    {er.name ?? `Item ${er.index + 1}`}: {er.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="block" aria-labelledby="csv-title">
        <div className="block__head">
          <h2 id="csv-title">Find subscriptions in a bank statement</h2>
          <Chip icon="lock">Optional</Chip>
        </div>
        <p className="muted small">
          Export a CSV from your bank or card and Recurly looks for charges that repeat. The file is read once in this instance and is not stored. Bank connections are not used.
        </p>
        <input ref={csvRef} type="file" accept=".csv,text/csv,text/plain" hidden onChange={onCsvFile} />
        <div className="csv__input">
          <Button icon="upload" onClick={() => csvRef.current?.click()} loading={analyze.isPending}>
            Choose a CSV
          </Button>
          <span className="faint small">or paste rows below</span>
        </div>
        <TextArea label="Statement rows" rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="Date,Description,Amount" />
        <div className="import__go">
          <Button disabled={!csvText.trim()} loading={analyze.isPending} onClick={() => runAnalyze(csvText)}>
            Look for repeats
          </Button>
        </div>

        {csv && (
          <div className="csv__result">
            <p className="muted small">
              Read {plural(csv.rows_read, 'row')}
              {csv.rows_skipped > 0 && `, skipped ${csv.rows_skipped}`}
              {csv.date_format && `, dates as ${csv.date_format}`}.
            </p>
            {csv.candidates.length === 0 ? (
              <p>No repeating charges were found.</p>
            ) : (
              <>
                <ul className="candidates">
                  {csv.candidates.map((c, i) => (
                    <li key={i}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={chosen.has(i)}
                          onChange={() =>
                            setChosen((prev) => {
                              const n = new Set(prev)
                              if (n.has(i)) n.delete(i)
                              else n.add(i)
                              return n
                            })
                          }
                        />
                        <span>
                          <strong>{c.name}</strong>
                          <small>
                            {plural(c.charges, 'charge')}, {fmtDate(c.first_seen, { year: true })} to {fmtDate(c.last_seen, { year: true })}
                          </small>
                        </span>
                      </label>
                      <span className="num">{fmtMoney(c.price, settings.data?.display_currency ?? 'USD')}</span>
                      <span className="faint">
                        every {c.interval_every === 1 ? c.interval_unit : `${c.interval_every} ${c.interval_unit}s`}
                      </span>
                      <Chip tone={c.confidence === 'high' ? 'accent' : 'default'}>{c.confidence}</Chip>
                    </li>
                  ))}
                </ul>
                <div className="import__go">
                  <Button variant="primary" loading={adding} disabled={chosen.size === 0} onClick={addChosen}>
                    Add {plural(chosen.size, 'subscription')}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
