// The simulated user's hands and eyes for task tests (docs/ux/README.md): a small "computer use" CLI over WebDriver against the
// web app built in dist/ and served locally. One process per command; the browser session lives in <run>/session.json.
//   node scripts/ux/act.mjs <run> start <path> <lang> [demo] | look | click <n> | type <n> <text> | key Enter|Escape | scroll down|up | back | stop
// <run>/target holds the app address and the geckodriver port ("http://127.0.0.1:4590 4591"). Every action (not start, look or
// stop) is one user step, appended to <run>/steps.log. There is no `url` command on purpose: a person cannot type addresses.
import fs from 'node:fs';

const [dir, cmd, ...args] = process.argv.slice(2);
const [APP, PORT] = fs.readFileSync(`${dir}/target`, 'utf8').trim().split(/\s+/);
const base = `http://127.0.0.1:${PORT}`;
const j = async (path, body, method = 'POST') => (await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
const sfile = `${dir}/session.json`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (line) => fs.appendFileSync(`${dir}/steps.log`, `${new Date().toISOString()} ${line}\n`);
const ELS = `
const vis = (e) => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && st.visibility !== 'hidden' && st.opacity !== '0'; };
const all = [...document.querySelectorAll('[role=button],button,a[href],input,textarea,select,[role=switch],[role=checkbox],[role=radio],[role=tab],[role=link]')].filter(vis);
window.__els = all;
return all.map((e, i) => { const label = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || '').trim().replace(/\\s+/g, ' ').slice(0, 80); const role = e.getAttribute('role') || e.tagName.toLowerCase(); const st = [e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-selected') === 'true' ? 'selected' : '', e.disabled || e.getAttribute('aria-disabled') === 'true' ? 'disabled' : ''].filter(Boolean).join(','); return i + ' [' + role + (st ? ':' + st : '') + '] "' + label + '"'; });`;
const sid = () => JSON.parse(fs.readFileSync(sfile, 'utf8')).id;
const run = (script, a = []) => j(`/session/${sid()}/execute/sync`, { script, args: a }).then((r) => r.value);

async function look() {
  const shot = (await j(`/session/${sid()}/screenshot`, null, 'GET')).value;
  const k = fs.readdirSync(dir).filter((f) => f.startsWith('shot-')).length + 1;
  const file = `${dir}/shot-${String(k).padStart(2, '0')}.png`;
  fs.writeFileSync(file, Buffer.from(shot, 'base64'));
  const els = await run(ELS);
  const text = await run('return document.body.innerText.slice(0, 2500)');
  console.log(`SCREENSHOT: ${file}\nURL: ${await run('return location.pathname')}\nTEXT:\n${text}\n\nCONTROLS:\n${els.join('\n')}`);
}
async function el(i) {
  await run(ELS);
  const r = await j(`/session/${sid()}/execute/sync`, { script: 'return window.__els[arguments[0]]', args: [Number(i)] });
  return r.value && Object.values(r.value)[0];
}

if (cmd === 'start') {
  const [path = '/', lang = 'cs', demo] = args;
  const s = await j('/session', { capabilities: { alwaysMatch: { 'moz:firefoxOptions': { args: ['-headless'], prefs: { 'intl.accept_languages': lang } } } } });
  fs.writeFileSync(sfile, JSON.stringify({ id: s.value.sessionId }));
  await j(`/session/${s.value.sessionId}/window/rect`, { width: 500, height: 900 });
  await j(`/session/${s.value.sessionId}/url`, { url: `${APP}${path}${demo === 'demo' ? '?demo' : ''}` });
  await wait(demo === 'demo' ? 25000 : 6000);
  await look();
} else if (cmd === 'stop') {
  await fetch(`${base}/session/${sid()}`, { method: 'DELETE' });
} else if (cmd === 'look') {
  await look();
} else {
  if (cmd === 'click') { const e = await el(args[0]); const label = await run('return (window.__els[arguments[0]].getAttribute("aria-label")||window.__els[arguments[0]].innerText||"").trim().slice(0,60)', [Number(args[0])]); await j(`/session/${sid()}/element/${e}/click`, {}); log(`click ${args[0]} "${label}"`); }
  else if (cmd === 'type') { const e = await el(args[0]); await j(`/session/${sid()}/element/${e}/clear`, {}); await j(`/session/${sid()}/element/${e}/value`, { text: args.slice(1).join(' ') }); log(`type ${args[0]} "${args.slice(1).join(' ')}"`); }
  else if (cmd === 'key') { const map = { Enter: '', Escape: '' }; await j(`/session/${sid()}/actions`, { actions: [{ type: 'key', id: 'k', actions: [{ type: 'keyDown', value: map[args[0]] }, { type: 'keyUp', value: map[args[0]] }] }] }); log(`key ${args[0]}`); }
  else if (cmd === 'scroll') { await run(`const dy=arguments[0];const sc=[...document.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+20&&/(auto|scroll)/.test(getComputedStyle(e).overflowY)&&e.getBoundingClientRect().height>200);(sc.pop()||document.scrollingElement).scrollBy(0,dy)`, [args[0] === 'up' ? -600 : 600]); log(`scroll ${args[0]}`); }
  else if (cmd === 'back') { await j(`/session/${sid()}/back`, {}); log('back'); }
  else { console.log('unknown command'); process.exit(1); }
  await wait(2500);
  await look();
}
