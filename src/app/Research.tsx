import { useCallback, useEffect, useRef, useState } from 'react';
import type { Entry, MaterialId, Research as R, Shelf, Status } from './data';
import { DiagramView } from './DiagramView';

const ORDER: MaterialId[] = ['findings', 'docs', 'diagram', 'source', 'bench', 'repro'];
const LEVEL: Record<Status, number> = { PLANNED: 0, 'IN DEVELOPMENT': 1, EXPERIMENTAL: 2, VERIFIED: 3 };

/** Four steps, filled as far as the evidence goes. */
function Gauge({ s }: { s: Status }) {
  return <span className="gauge" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={i <= LEVEL[s] ? 'f' : ''} />)}</span>;
}

function open(e: Entry, m: MaterialId): string {
  if (m === 'findings' || m === 'diagram') return 'HERE';
  const s = e[m] as Shelf;
  return s.state === 'private' ? (m === 'repro' ? 'HERE' : 'PRIVATE') : s.state === 'none' ? 'NONE YET' : s.state === 'data' ? 'HERE' : 'OPEN';
}

function Table({ s }: { s: Shelf }) {
  const max = s.bar !== undefined ? Math.max(...s.rows!.map((r) => parseFloat(r[s.bar!]))) : 0;
  return (
    <div className="scroll">
      <table>
        <caption>{s.title}</caption>
        <thead><tr>{s.columns!.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {s.rows!.map((r, i) => (
            <tr key={i}>
              {r.map((v, k) => (
                <td key={k} className={k === s.bar ? 'bar' : ''}>
                  {k === s.bar && <span className="b" style={{ width: `${(parseFloat(v) / max) * 100}%` }} />}
                  <span>{v}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Panel({ e, m, r }: { e: Entry; m: MaterialId; r: R }) {
  if (m === 'findings') return (
    <>
      <ol className="find">{e.findings.map((f, i) => <li key={i}>{f}</li>)}</ol>
      <p className="limit"><b>Not established.</b> {e.limit}</p>
    </>
  );
  if (m === 'diagram') return <DiagramView d={e.diagram} title={e.title} />;
  const s = e[m] as Shelf;
  return (
    <>
      {s.state === 'data' && <Table s={s} />}
      {s.steps && <pre tabIndex={0}>{s.steps.join('\n')}</pre>}
      {s.items && <ul className="files">{s.items.map((i) => <li key={i}>{s.url ? <a href={s.url}>{i}</a> : i}</li>)}</ul>}
      {s.note && <p>{s.note}</p>}
      {s.state === 'private' && <p className="priv">{r.private}</p>}
    </>
  );
}

function Row({ e, r, isOpen, toggle }: { e: Entry; r: R; isOpen: boolean; toggle: () => void }) {
  const [m, setM] = useState<MaterialId>('findings');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const key = (ev: React.KeyboardEvent, i: number) => {
    const d = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    ev.preventDefault();
    const n = (i + d + ORDER.length) % ORDER.length;
    setM(ORDER[n]);
    tabs.current[n]?.focus();
  };
  return (
    <li className={`entry${isOpen ? ' open' : ''}`} id={`r-${e.slug}`}>
      <h3>
        <button aria-expanded={isOpen} aria-controls={`p-${e.slug}`} onClick={toggle}>
          <span className="n">{e.id}</span>
          <span className="t">{e.title}</span>
          <span className="g">{e.target}</span>
          <span className="s"><Gauge s={e.status} />{e.status}</span>
        </button>
      </h3>
      <div id={`p-${e.slug}`} className="body" hidden={!isOpen}>
        <div className="abs">
          <p>{e.abstract}</p>
          <dl>
            <dt>Status</dt><dd>{r.statuses[e.status]}</dd>
            <dt>Results from</dt><dd>{e.obtained}</dd>
          </dl>
        </div>
        <div className="mat" role="tablist" aria-label={`Materials for ${e.title}`} aria-orientation="vertical">
          {ORDER.map((k, i) => {
            const st = open(e, k);
            return (
              <button key={k} ref={(el) => { tabs.current[i] = el; }} role="tab" id={`t-${e.slug}-${k}`} aria-selected={m === k} aria-controls={`c-${e.slug}`} tabIndex={m === k ? 0 : -1} onClick={() => setM(k)} onKeyDown={(ev) => key(ev, i)}>
                <span>{r.materials[k]}</span><span className={`st${st === 'HERE' || st === 'OPEN' ? '' : ' off'}`}>{st}</span>
              </button>
            );
          })}
        </div>
        <div className="con" role="tabpanel" id={`c-${e.slug}`} aria-labelledby={`t-${e.slug}-${m}`}><Panel e={e} m={m} r={r} /></div>
      </div>
    </li>
  );
}

/** Scene 06. No jokes from here on. */
export function Research({ r, onLayout }: { r: R; onLayout?: () => void }) {
  const [cur, setCur] = useState<string | null>(null);
  const toggle = useCallback((id: string) => setCur((c) => (c === id ? null : id)), []);
  useEffect(() => { onLayout?.(); }, [cur, onLayout]);
  const count = (s: Status) => r.entries.filter((e) => e.status === s).length;
  return (
    <>
      <header className="rh">
        <h2>Research index</h2>
        <span>{r.entries[0].id} — {r.entries[r.entries.length - 1].id}</span>
      </header>
      <ol className="idx">{r.entries.map((e) => <Row key={e.id} e={e} r={r} isOpen={cur === e.id} toggle={() => toggle(e.id)} />)}</ol>
      <footer className="rf">
        <p className="state">{r.notice}</p>
        <dl className="key">
          {(Object.keys(r.statuses) as Status[]).map((s) => (
            <div key={s}><dt><Gauge s={s} />{s}</dt><dd>{r.statuses[s]}</dd><dd className="c">{count(s)}</dd></div>
          ))}
        </dl>
        <p className="asof">As of {r.asOf}</p>
      </footer>
    </>
  );
}
