import type { Content } from './data';
import { Logo } from './Logo';
import { Research } from './Research';
import { FORWARD_NAMES, REVERSE_NAMES } from '../stage/acts/Supply.names';

const still = (n: string) => new URL(`stills/${n}.webp`, document.baseURI).href;

/** The film as a printed programme, for machines without WebGL. Same order, same words, held frames. */
export function Print({ content }: { content: Content }) {
  const { product: P, research: R, receipt: C, site: S } = content;
  return (
    <main className="print">
      <header id="nav"><a href="#top"><Logo /></a><nav aria-label="Main"><a href="#y1">Y1</a><a href="#research">RESEARCH</a>{S.github ? <a href={S.github}>GITHUB</a> : <span className="nolink" tabIndex={0} data-note={S.pending}>GITHUB</span>}</nav></header>
      <section id="top"><h1 className="sr">Their silicon. Our rules.</h1><img src={still('silicon')} alt="THEIR SILICON, set so large it leaves the page, with a die visible inside the letters" width="1600" height="1000" /><img src={still('rules')} alt="OUR RULES, projected onto the same die from above" width="1600" height="1000" loading="lazy" /></section>
      <section id="y1"><h2 className="sr">Introducing Y1.</h2><img src={still('y1')} alt="INTRODUCING Y1. The accelerator in front of its own name" width="1600" height="1000" loading="lazy" /><img src={still('open')} alt="The accelerator taken apart in layers" width="1600" height="1000" loading="lazy" />
        <dl className="pl">{Object.values(P.parts).map((p) => <div key={p.name}><dt>{p.name}</dt><dd>{p.lines.map((l) => <span key={l}>{l}<br /></span>)}<small>{p.basis}</small></dd></div>)}</dl><p className="foot2">{P.notice.join(' ')}</p>
        <img src={still('mine')} alt="The bare metal under the previous owner's sticker, engraved MINE" width="1600" height="1000" loading="lazy" /></section>
      <section className="pn">{P.numbers.map((n) => <p key={n.value}><b>{n.value}</b>{n.unit}</p>)}<p className="foot2">{P.numbersNote.join(' ')}</p></section>
      <section className="pp" data-theme="paper"><p className="p1">&lt; <span className="won">₩</span>500,000.</p><p className="p2">FOR ALL FOUR.</p><p className="foot2">{C.figure}. {C.caption.join('. ')}. {C.credit}. {C.status === 'placeholder' ? C.alt : ''}</p></section>
      <section className="ps" data-theme="paper"><h2>OUR SUPPLY CHAIN RUNS BACKWARDS.</h2><img src={still('line')} alt="Works drawing of a conveyor that ends in a shredder" width="1600" height="1000" loading="lazy" /><ol>{FORWARD_NAMES.map((n) => <li key={n}>{n}</li>)}</ol><p className="p2"><s>END</s> OF LIFE.</p></section>
      <section className="ps" data-theme="carbon"><img src={still('back')} alt="The same drawing as a negative, running the other way" width="1600" height="1000" loading="lazy" /><ol>{REVERSE_NAMES.map((n) => <li key={n}>{n}</li>)}</ol><p className="p2">START OF LIFE.</p><p className="say">Your depreciation is our R&amp;D budget.</p></section>
      <section data-act="research" id="research" className="on" data-theme="paper"><Research r={R} /></section>
      <section><img src={still('desk')} alt="A desk at night: one lamp, a sheet of black paper, four used accelerators and a workstation" width="1600" height="1000" loading="lazy" /><p className="say">All of this started with four used accelerators.</p></section>
      <footer className="pf"><p>THEIR SILICON.<br />OUR RULES.</p><p>YOINK RESEARCH<br />DEPARTMENT OF UNINTENDED APPLICATIONS</p><p>SEOUL, REPUBLIC OF KOREA</p><p className="fl">{S.github ? <a href={S.github}>GITHUB</a> : <span className="nolink" tabIndex={0} data-note={S.pending}>GITHUB</span>}<a href="#research">RESEARCH</a>{S.contact ? <a href={S.contact}>CONTACT</a> : <span className="nolink" tabIndex={0} data-note={S.pending}>CONTACT</span>}</p><p>All trademarks belong to their respective owners.<br />So did the hardware.</p></footer>
    </main>
  );
}
