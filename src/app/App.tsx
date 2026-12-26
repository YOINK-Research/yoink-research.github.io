import { useCallback, useEffect, useRef, useState } from 'react';
import type { Content, Site } from './data';
import { Logo } from './Logo';
import { Print } from './Print';
import { Research } from './Research';
import type { Show } from './show';
import { LENGTH } from '../stage/timing';
import { FORWARD_NAMES, REVERSE_NAMES } from '../stage/acts/Supply.names';
import { Word } from './Word';
import { received } from '../stage/model';

const instagram = /Instagram/i.test(navigator.userAgent);

/** Letters that can be pulled off the page one by one. */
const Chars = ({ children }: { children: string }) => <>{[...children].map((c, i) => <span key={i} className="ch">{c === ' ' ? '\u00a0' : c}</span>)}</>;

function Out({ href, site, children }: { href: string | null; site: Site; children: string }) {
  if (href) return <a href={href}>{children}</a>;
  return <span className="nolink" tabIndex={0} data-note={site.pending}>{children}<span className="sr"> ({site.pending.toLowerCase()})</span></span>;
}

/** Show a loading message even if the first byte has not arrived. */
function Received() {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    const t = setInterval(() => { if (performance.now() - t0 > 1200) setKb(Math.round(received.bytes / 1024)); }, 250);
    return () => clearInterval(t);
  }, []);
  return <p id="kb">{kb ? `${kb.toLocaleString('en')} KB RECEIVED` : 'LOADING…'}</p>;
}

export function App({ content }: { content: Content }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<Show | null>(null);
  const [gl, setGl] = useState(() => !new URLSearchParams(location.search).has('nogl'));
  const [tapped, setTapped] = useState(false);
  const [phase, setPhase] = useState('loading');
  const [snd, setSnd] = useState(false);
  const { product: P, research: R, receipt: C, site: S } = content;

  useEffect(() => {
    if (!gl) {
      const html = document.documentElement;
      html.classList.remove('locked', 'paper', 'strip', 'mute', 'branded');
      html.classList.add('no-gl');
      delete html.dataset.phase;
      delete html.dataset.act;
      return;
    }
    // Keep the controls and the stills page usable while Three.js is in flight.
    let cancelled = false;
    const debug = window as Window & { show?: Show };
    void import('./show').then(async ({ Show }) => {
      if (cancelled) return;
      const s = new Show(canvas.current!, content, setPhase, () => setGl(false), instagram);
      show.current = debug.show = s;
      const tool = /^#(fps|bench)$/.exec(location.hash)?.[1];
      if (tool) void import('./bench').then((m) => { if (!cancelled) m.bench(s, tool === 'bench'); });
      await s.start();
    }).catch((e) => {
      if (cancelled) return;
      console.warn('stage unavailable', e);
      setGl(false);
    });
    return () => {
      cancelled = true;
      show.current?.destroy();
      show.current = null;
      delete debug.show;
    };
  }, [content, gl]);

  // A tap during loading counts. A cancelled touch must not reset the pull.
  useEffect(() => {
    if (tapped && phase === 'idle') show.current?.press();
  }, [tapped, phase]);

  const loading = phase === 'loading';
  const entering = tapped && !loading && phase !== 'run';
  const showLoading = loading && (!instagram || tapped);
  useEffect(() => {
    if (!gl || !instagram || (!loading && !entering)) return;
    const timer = window.setTimeout(() => setGl(false), loading ? 12000 : 8000);
    return () => clearTimeout(timer);
  }, [gl, loading, entering]);

  const go = useCallback((id: 'y1' | 'research') => (e: React.MouseEvent) => { e.preventDefault(); show.current?.goto(id); }, []);
  const layout = useCallback(() => { requestAnimationFrame(() => show.current?.measure()); }, []);

  if (!gl) return <Print content={content} />;

  return (
    <>
      <a className="jump" href="#research" onClick={go('research')}>Skip to research</a>
      <div id="tall" aria-hidden="true" />
      <canvas ref={canvas} id="stage" aria-hidden="true" />
      <i id="prog" aria-hidden="true" />

      {/* ------------------------------------------------------------ prologue */}
      {phase !== 'run' && (
        <div id="intro">
          {instagram
            ? <button id="hold" aria-label="Tap to Yoink" onPointerDown={() => setTapped(true)} onClick={() => setTapped(true)} />
            : <div id="hold" />}
          <p className="tag lean"><Chars>PROPERTY OF PREVIOUS OWNER</Chars><br /><br /><Chars>ASSET NO. 0001</Chars><br /><Chars>STATUS / DECOMMISSIONED</Chars></p>
          <button id="skip" className="lean" onClick={() => loading ? setGl(false) : show.current?.skip()}><Chars>SKIP INTRO</Chars></button>
          <p className="prompt"><span id="holdword" className={showLoading ? 'wait' : ''}><Chars>{instagram ? 'TAP TO YOINK.' : 'HOLD TO YOINK.'}</Chars></span></p>
          {showLoading && <Received />}
          <svg id="tetherbox" aria-hidden="true"><path id="tether" /></svg>
          <div className="slam" aria-hidden="true"><div className="turn"><div id="yoink"><Word id="yoink" /></div></div></div>
          <p className="sr" role="status">{phase === 'loading' ? 'Loading.' : phase === 'idle' && !instagram ? 'Hold the space bar, or press and hold anywhere, to take the accelerator.' : phase === 'slam' ? 'YOINK.' : ''}</p>
        </div>
      )}

      {/* ------------------------------------------------------------ brand */}
      <header id="nav">
        <a href="#top" onClick={(e) => { e.preventDefault(); show.current?.goto('manifesto' as never); }} aria-label="YOINK Research, back to start"><Logo /></a>
        <nav aria-label="Main"><a href="#y1" onClick={go('y1')}>Y1</a><a href="#research" onClick={go('research')}>RESEARCH</a><Out href={S.github} site={S}>GITHUB</Out></nav>
      </header>
      <button id="sound" aria-pressed={snd} onClick={() => setSnd(show.current?.toggleSound() ?? false)}><i aria-hidden="true" />SOUND {snd ? 'ON' : 'OFF'}</button>

      {/* ------------------------------------------------------------ page layer over the stage */}
      <div id="ui">
        <div data-ui="y1">
          <svg id="lines" aria-hidden="true"><polyline id="leader" /><g id="pin"><path d="M-5 0H5M0-5V5" /></g></svg>
          {Object.entries(P.parts).map(([k, v]) => (
            <div key={k} id={`lb-${k}`} className="label"><h3>{v.name}</h3>{v.lines.map((l) => <p key={l}>{l}</p>)}<p className="basis">{v.basis}</p></div>
          ))}
          <p id="concept" className="foot">{P.notice.map((l) => <span key={l}>{l}<br /></span>)}</p>
          <div id="spec"><h3>{P.sticker.title}</h3><dl>{P.sticker.rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>
          <button id="peel" aria-label="Peel off the previous owner's sticker" />
        </div>
        <div data-ui="numbers">
          <div id="units">{P.numbers.map((n) => <p key={n.value}><span className="sr">{n.value} </span>{n.unit}</p>)}</div>
          <p id="foot" className="foot">{P.numbersNote.map((l) => <span key={l}>{l}<br /></span>)}</p>
        </div>
        <div data-ui="ledger">
          <div id="price"><p className="p1">&lt; <span className="won">₩</span>500,000.</p><p className="p2">FOR ALL FOUR.</p></div>
          <div id="plaque"><p>{C.figure}</p><p>{C.caption.map((l) => <span key={l}>{l}<br /></span>)}</p><p>{C.credit}</p>{C.status === 'placeholder' && <p className="ph">TEMPORARY ASSET. THE ORIGINAL HANGS HERE WHEN IT IS READY.</p>}</div>
        </div>
        <div data-ui="supply">
          <div id="scm" className="big"><div className="turn"><Word id="scm1" /><Word id="scm2" /><Word id="scm3" /></div></div>
          <div id="life" className="big"><div className="turn">
            <div className="l1">
              <div className="a"><Word id="end" /><svg id="strike" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><path d="M-30 171 L38 118 L122 137 L240 96 L371 128 L482 101 L600 122 L742 84 L868 112 L1034 71 L1022 158 L905 176 L820 163 L664 197 L531 178 L402 206 L268 184 L150 211 L64 193 L-22 226 Z" /></svg></div>
              <div className="b"><Word id="start" /></div>
            </div>
            <Word id="oflife" />
          </div></div>
          <p id="budget" className="say">Your depreciation is our R&amp;D budget.</p>
        </div>
        <div data-ui="ending"><p id="four" className="say">All of this started with four used accelerators.</p></div>
      </div>
      <p id="say" className="sr" role="status" aria-live="polite" />

      {/* ------------------------------------------------------------ the document: its height is the timeline, its text is for everyone else */}
      <main id="top" inert={phase !== 'run'}>
        <h1 className="sr">YOINK Research. Their silicon. Our rules.</h1>
        <section data-act="manifesto" style={{ height: `${LENGTH.manifesto * 100}svh` }}><div className="sr"><h2>Their silicon. Our rules.</h2></div></section>
        <section data-act="y1" id="y1" style={{ height: `${LENGTH.y1 * 100}svh` }}>
          <div className="sr"><h2>Introducing Y1.</h2><p>{P.notice.join(' ')}</p><ul>{Object.values(P.parts).map((p) => <li key={p.name}>{p.name}: {p.lines.join('. ')}. Source: {p.basis}.</li>)}</ul><p>On the back, an old asset sticker. {P.sticker.rows.map((r) => r.join(': ')).join('. ')}. Under it, engraved in the metal: MINE.</p></div>
        </section>
        <section data-act="numbers" style={{ height: `${LENGTH.numbers * 100}svh` }}><div className="sr"><h2>The numbers</h2><ul>{P.numbers.map((n) => <li key={n.value}>{n.value} {n.unit}</li>)}</ul><p>{P.numbersNote.join(' ')}</p></div></section>
        <section data-act="ledger" style={{ height: `${LENGTH.ledger * 100}svh` }}><div className="sr"><h2>Under 500,000 won, for all four.</h2><p>{C.figure}. {C.caption.join(', ')}. {C.credit}. {C.alt}</p></div></section>
        <section data-act="supply" style={{ height: `${LENGTH.supply * 100}svh` }}>
          <div className="sr"><h2>Our supply chain runs backwards.</h2><ol>{FORWARD_NAMES.map((n) => <li key={n}>{n}</li>)}</ol><p>End of life is struck out. The belt reverses.</p><ol>{REVERSE_NAMES.map((n) => <li key={n}>{n}</li>)}</ol><p>Start of life. Your depreciation is our R&amp;D budget.</p></div>
        </section>
        <section data-act="research" id="research" data-theme="paper"><Research r={R} onLayout={layout} /></section>
        <section data-act="ending" style={{ height: `${LENGTH.ending * 100}svh` }}><div className="sr"><p>The studio was a sheet of black paper on a desk. All of this started with four used accelerators.</p></div></section>
        <section data-act="coda" id="coda" data-theme="carbon">
          <p className="motto" role="img" aria-label="THEIR SILICON. OUR RULES."><Word id="their" /><Word id="silicon" /><Word id="our" /><Word id="rules" /></p>
          <footer>
            <p>YOINK RESEARCH<br />DEPARTMENT OF UNINTENDED APPLICATIONS</p>
            <p>SEOUL, REPUBLIC OF KOREA</p>
            <p className="fl"><Out href={S.github} site={S}>GITHUB</Out><a href="#research" onClick={go('research')}>RESEARCH</a><Out href={S.contact} site={S}>CONTACT</Out></p>
            <p className="tm">All trademarks belong to their respective owners.<br />So did the hardware.</p>
          </footer>
        </section>
      </main>
    </>
  );
}
