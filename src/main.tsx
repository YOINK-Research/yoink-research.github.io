import { createRoot } from 'react-dom/client';
import 'virtual:design.css';
import './style.css';
import { App } from './app/App';
import { loadContent } from './app/data';

const root = createRoot(document.getElementById('root')!);
loadContent().then((c) => root.render(<App content={c} />)).catch((e) => {
  console.error(e);
  document.documentElement.classList.remove('locked');
  document.getElementById('root')!.innerHTML = '<p style="padding:24px;font:14px/1.5 monospace;color:var(--white)">Content files did not load. Reload the page to try again.</p>';
});
