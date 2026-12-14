// A survey of what the band answers: only questions (docs/PROTOCOL.md), nothing that sets, starts or erases anything. It shows
// which functions of the CRP protocol this firmware knows, also those Da Halo hides for the Vital or never uses.
import { frame, toHex } from './protocol.ts';

export type Probe = {
  id: string;
  section: string;
  name: string;
  frame: Uint8Array;
  /** The first payload bytes the reply must repeat (a sub-command). */
  match?: number[];
  /** The reply's payload in words; without it the payload is shown as hex. */
  read?: (p: Uint8Array) => string;
};
export type ProbeResult = { id: string; answered: boolean; text: string; hex: string };

const le16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const le32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 2 ** 24;
const f32 = (b: Uint8Array, i: number) => Math.round(new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true) * 100) / 100;
const text = (p: Uint8Array) => String.fromCharCode(...Array.from(p).filter((b) => b >= 0x20 && b < 0x7f)) || '(empty)';
const yes = (v: number | undefined) => (v ? 'yes' : 'no');
const onOff = (p: Uint8Array, i = 0) => (p.length > i ? (p[i] ? 'on' : 'off') : '(no value)');
const need = (n: number, read: (p: Uint8Array) => string) => (p: Uint8Array) => (p.length >= n ? read(p) : `short reply (${p.length} bytes)`);
const interval = (p: Uint8Array) => (!p.length ? '(no value)' : p[0] === 0 ? 'off' : p[0] === 255 ? 'continuous' : `every ${p[0] * 5} min`);
const list = (p: Uint8Array, from = 0) => (p.length > from ? Array.from(p.subarray(from)).join(', ') : 'none');
/** How many slots of a day's series hold a value, and their range. */
const series = (from: number, wide: boolean, scale: number, unit: string) => (p: Uint8Array) => {
  const v: number[] = [];
  for (let i = from; i + (wide ? 1 : 0) < p.length; i += wide ? 2 : 1) {
    const x = wide ? le16(p, i) : p[i];
    if (x > 0 && x < (wide ? 0xffff : 0xff)) v.push(x / scale);
  }
  return v.length ? `${v.length} values, ${Math.min(...v)}–${Math.max(...v)} ${unit}` : 'answered, but no values';
};

const q = (section: string, name: string, group: number, cmd: number, payload: number[] = [], read?: Probe['read'], match?: number[]): Probe => ({
  id: `${group}/${cmd}${payload.length ? `/${payload.join('.')}` : ''}`, section, name, frame: frame(group, cmd, payload), read, match,
});

const DEVICE = 'Device';
const MEASURE = 'Measuring and sensors';
const GOMORE = 'Algorithms in the band (GoMore)';
const HISTORY = 'Stored data';
const SETTINGS = 'Settings and control';
const RECORD = 'Audio recording';
const SERVICE = 'Service';

export const PROBES: Probe[] = [
  q(DEVICE, 'Firmware version', 3, 3, [], text),
  q(DEVICE, 'Firmware fingerprint', 3, 4, [], text),
  q(DEVICE, 'Serial number', 5, 13, [], text),
  q(DEVICE, 'Product kind', 5, 17, [], (p) => (p[0] === 0 ? 'ring' : p[0] === 1 ? 'screenless band' : `kind ${p[0]}`)),
  q(DEVICE, 'Device type and name', 5, 2, [], (p) => { const a = p[0] ?? 0; const b = p[1 + a] ?? 0; return `${text(p.subarray(1, 1 + a))}, ${text(p.subarray(2 + a, 2 + a + b))}`; }),
  q(DEVICE, 'Color, size, type', 5, 0, [], (p) => `color ${p[0]}, size ${p[1]}, type ${p[2]}`),
  q(DEVICE, 'Warranty activation state', 5, 7, [], (p) => ['not activated', 'activating', 'activated'][p[0]] ?? `state ${p[0]}`),
  q(DEVICE, 'Battery and voltage', 3, 6, [], (p) => `${p[0]} %${p.length >= 3 ? `, ${le16(p, 1)} mV` : ''}`),
  q(DEVICE, 'Restart count', 3, 13, [], need(2, (p) => `${le16(p, 0)}×`)),
  q(DEVICE, 'Band on the wrist', 3, 7, [], (p) => yes(p[0])),
  q(DEVICE, 'Bluetooth signal strength', 2, 39, [], (p) => (p[0] ? 'high' : 'low')),
  q(DEVICE, 'Received command counts', 3, 27, [], need(9, (p) => `${le32(p, 1)} and ${le32(p, 5)}`)),

  q(MEASURE, 'All-day heart rate', 2, 6, [], interval),
  q(MEASURE, 'All-day HRV', 2, 7, [], interval),
  q(MEASURE, 'Blood oxygen sensor', 2, 37, [], (p) => ['none', 'during sleep only', 'all day'][p[0]] ?? `kind ${p[0]}`),
  q(MEASURE, 'Blood oxygen measuring interval', 2, 8, [], interval),
  q(MEASURE, 'All-day stress', 2, 45, [], interval),
  q(MEASURE, 'Temperature measuring', 2, 21, [], (p) => `${onOff(p)}${p.length > 1 ? `, ${['none', 'during sleep', 'all day'][p[1]] ?? `kind ${p[1]}`}` : ''}`),
  q(MEASURE, 'Resting heart rate', 2, 51, [], (p) => (p[0] ? 'supported' : 'not supported')),
  q(MEASURE, 'High heart rate alert', 2, 5, [], need(2, (p) => `${onOff(p)}, limit ${p[1]}`)),
  q(MEASURE, 'Real-time heart rate', 1, 42, [0], (p) => onOff(p, 1), [0]),
  q(MEASURE, 'Measuring state', 2, 24, [], (p) => (p[0] ? `value ${p[0]} (meaning unknown)` : 'not measuring')),

  q(GOMORE, 'GoMore support', 7, 0, [], (p) => `${yes(p[0])}${p.length > 1 ? `, kind ${p[1]}` : ''}`),
  q(GOMORE, 'License key stored', 7, 1, [], (p) => yes(p[0])),
  q(GOMORE, 'Algorithm version', 7, 13),
  q(GOMORE, 'Sleep state now', 7, 10, [], (p) => ((p.length > 1 ? p[1] : p[0]) ? 'asleep' : 'awake')),
  q(GOMORE, 'Sleep list', 7, 4, [], (p) => `${Array.from({ length: p.length >> 2 }, (_, i) => le32(p, i * 4)).filter((t) => t > 86_400).length} stored`),
  q(GOMORE, 'Chronotype', 7, 7, [], need(4, (p) => `${['undetermined', 'owl', 'hummingbird', 'lark'][p[1]] ?? p[1]}, collection state ${p[0]}`)),
  q(GOMORE, 'Body energy now', 7, 12, [], need(2, (p) => `${le16(p, 0) / 10} %`)),
  q(GOMORE, 'Body energy today', 7, 14, [0, 0], series(2, true, 10, '%'), [0, 0]),
  q(GOMORE, 'Breathing rate now', 7, 16, [0], need(9, (p) => `${f32(p, 1)} breaths/min, confidence ${f32(p, 5)}`), [0]),
  q(GOMORE, 'Breathing rate yesterday', 7, 16, [1, 1], need(10, (p) => `${f32(p, 2)} breaths/min, confidence ${f32(p, 6)}`), [1, 1]),
  q(GOMORE, 'Energy expenditure now', 7, 17, [0], need(13, (p) => `${f32(p, 1)} total, fat ${f32(p, 5)}, carbs ${f32(p, 9)}`), [0]),
  q(GOMORE, 'Sleep apnea: state', 7, 15, [0], (p) => `state ${p[1] ?? '?'}`, [0]),
  q(GOMORE, 'Sleep apnea: input', 7, 15, [2], need(4, (p) => `SpO2 ${p[1]}, stage ${p[2]}, state ${p[3]}`), [2]),
  q(GOMORE, 'Sleep apnea: result', 7, 15, [3], need(4, (p) => `apnea ${p[1]}, signal quality ${p[2]}, state ${p[3]}${p.length >= 14 ? `, AHI ${f32(p, 4)}, ODI ${f32(p, 8)}, drops ${le16(p, 12)}` : ''}`), [3]),
  q(GOMORE, 'Cycle prediction', 7, 18, [0], (p) => (p[1] ? 'supported' : 'not supported'), [0]),
  q(GOMORE, 'Detected activities', 7, 8, [], (p) => `${Array.from({ length: p.length >> 2 }, (_, i) => le32(p, i * 4)).filter((t) => t > 86_400).length} stored`),

  q(HISTORY, 'Heart rate every 5 minutes (today)', 2, 15, [0, 0], series(2, false, 1, 'bpm'), [0, 0]),
  q(HISTORY, 'HRV (today)', 2, 16, [0, 0], series(2, true, 1, 'ms'), [0, 0]),
  q(HISTORY, 'Blood oxygen (today)', 2, 17, [0, 0], series(2, false, 1, '%'), [0, 0]),
  q(HISTORY, 'Stress (today)', 2, 47, [0, 0], series(2, false, 1, ''), [0, 0]),
  q(HISTORY, 'Skin temperature (today)', 2, 22, [0, 0], series(2, true, 10, '°C'), [0, 0]),
  q(HISTORY, 'Skin temperature (yesterday)', 2, 22, [1, 0], series(2, true, 10, '°C'), [1, 0]),
  q(HISTORY, 'Movement by minute (today)', 2, 19, [0, 0], series(2, false, 1, ''), [0, 0]),
  q(HISTORY, 'Steps by half hour (today)', 2, 18, [0], series(1, true, 1, 'steps'), [0]),
  q(HISTORY, 'Daily total (today)', 2, 13, [0], need(17, (p) => `${le32(p, 1)} steps, ${Math.round(le32(p, 5) / 10_000)} kcal, ${Math.round(le32(p, 13) / 100)} m`), [0]),
  q(HISTORY, 'Energy by half hour (today)', 2, 55, [0], (p) => `${Math.max(0, (p.length - 1) >> 2)} slots`, [0]),
  q(HISTORY, 'Active minutes (today)', 2, 56, [0], series(1, false, 1, 'min'), [0]),
  q(HISTORY, 'Resting heart rate (today)', 2, 52, [0], need(2, (p) => `${p[1]} bpm`), [0]),
  q(HISTORY, 'Night sleep record 2/14 (today)', 2, 14, [0], (p) => `${Math.max(0, (p.length - 1) / 3) | 0} records`, [0]),
  q(HISTORY, 'Single heart rate measurements', 2, 9, [], (p) => `${Math.max(0, (p.length - 1) / 5) | 0} records`),
  q(HISTORY, 'Single HRV measurements', 2, 10, [], (p) => `${Math.max(0, (p.length - 1) / 6) | 0} records`),
  q(HISTORY, 'Single blood oxygen measurements', 2, 11, [], (p) => `${Math.max(0, (p.length - 1) / 5) | 0} records`),
  q(HISTORY, 'Single stress measurements', 2, 25, [], (p) => `${Math.max(0, (p.length - 1) / 5) | 0} records`),
  q(HISTORY, 'Workout list', 2, 20, [0], (p) => { let n = 0; for (let i = 1; i + 4 < p.length; i += 5) if (le32(p, i) > 86_400) n++; return `${n} stored`; }, [1]),
  q(HISTORY, 'Battery voltage by day', 2, 27, [0, 0], (p) => {
    const v: number[] = [];
    for (let i = 4; i + 1 < p.length; i += 4) if (le16(p, i) > 0 && le16(p, i) < 0xffff) v.push(le16(p, i));
    return v.length ? `${v.length} values, ${Math.min(...v)}–${Math.max(...v)} mV` : 'answered, but no values';
  }, [0, 0]),

  q(SETTINGS, 'Daily goals', 2, 2, [], need(12, (p) => `${le32(p, 0)} steps, ${le16(p, 4)} kcal, ${le16(p, 6)} min`)),
  q(SETTINGS, 'Training day goals', 2, 3, [], need(14, (p) => `${onOff(p)}, days ${p[1]}`)),
  q(SETTINGS, 'Move reminder', 2, 4, [], need(5, (p) => `${onOff(p)}, ${p[1]}–${p[2]} h`)),
  q(SETTINGS, 'Alarms', 9, 1, [3], (p) => `${Math.max(0, (p.length - 2) >> 3)} stored`),
  q(SETTINGS, 'Vibration strength', 9, 0, [1], (p) => ['off', 'weak', 'medium', 'strong'][p[1]] ?? `level ${p[1]}`),
  q(SETTINGS, 'Workout kinds', 2, 12, [], (p) => list(p, 1)),
  q(SETTINGS, 'Workout state', 2, 23, [], need(2, (p) => (p[1] ? `running (kind ${p[0]})` : 'not running'))),
  q(SETTINGS, 'Notification kinds', 2, 29, [], (p) => list(p)),
  q(SETTINGS, 'SOS', 2, 32, [], (p) => onOff(p)),
  q(SETTINGS, 'Camera shutter', 2, 38, [], (p) => onOff(p)),
  q(SETTINGS, 'Phone control (2/26)', 2, 26, [], (p) => `${onOff(p)}${p.length > 1 ? `, mode ${p[1]}` : ''}`),
  q(SETTINGS, 'Phone control (2/40)', 2, 40, [], (p) => `${onOff(p)}${p.length > 1 ? `, mode ${p[1]}` : ''}`),
  q(SETTINGS, 'Reader mode', 2, 34, [], (p) => `mode ${p[0]}`),
  q(SETTINGS, 'LED', 3, 31, [2], (p) => onOff(p, 1), [2]),
  q(SETTINGS, 'Display: timeout', 2, 41, [], (p) => `${p[0]} s`),
  q(SETTINGS, 'Display: brightness', 2, 42, [], (p) => `${p[0]}`),
  q(SETTINGS, 'Display: available items', 2, 43, [], (p) => list(p, 1)),
  q(SETTINGS, 'Display: selected items', 2, 44, [], (p) => list(p, 1)),

  q(RECORD, 'Recording storage', 10, 11, [], (p) => yes(p[0])),
  q(RECORD, 'Recording state', 10, 0, [], (p) => ['not recording', 'recording', 'paused'][p[0]] ?? `state ${p[0]}`),
  q(RECORD, 'Recording memory', 10, 2, [], need(16, (p) => `${le32(p, 4)} files, ${le32(p, 12)} of ${le32(p, 8)} bytes`)),
  q(RECORD, 'Recording settings', 10, 9, [], need(3, (p) => `${onOff(p)}, ${le16(p, 1)} min`)),
  q(RECORD, 'Recording mode', 10, 14, [0], (p) => `mode ${p[1] ?? '?'}`, [0]),
  q(RECORD, 'Real-time translation', 10, 13, [], (p) => (p[0] === 1 ? 'supported' : 'not supported')),

  q(SERVICE, 'Internal band log', 12, 0, [], need(9, (p) => `${le32(p, 1)} bytes${p[0] ? ', being sent now' : ''}`)),
  q(SERVICE, 'Hardware test capabilities', 6, 5, [], (p) => list(p)),
  q(SERVICE, 'Last hardware test result', 6, 6, [], (p) => list(p)),
];

const DIS_NAME: Record<string, string> = {
  '2a23': 'System ID', '2a24': 'Model', '2a25': 'Serial number (Bluetooth)', '2a26': 'Firmware version (Bluetooth)', '2a27': 'Hardware version',
  '2a28': 'Software version', '2a29': 'Manufacturer',
};
export const IDENTITY = 'Bluetooth identity';

/**
 * The Bluetooth address as far as a web page can see it: the browser hides it, but a system id (2a23) is often the address with
 * FF FE in the middle, in either byte order. Null when the id does not look like one.
 */
export function macFromSystemId(id: Uint8Array): string | null {
  if (id.length !== 8) return null;
  const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(':');
  if (id[3] === 0xfe && id[4] === 0xff) return hex([id[7], id[6], id[5], id[2], id[1], id[0]]);
  if (id[3] === 0xff && id[4] === 0xfe) return hex([id[0], id[1], id[2], id[5], id[6], id[7]]);
  return null;
}

/** The rows of the Device Information service, with the address read from the system id where it can be. */
export function identityResults(info: Record<string, Uint8Array>): ProbeResult[] {
  const out: ProbeResult[] = [];
  const sys = info['2a23'];
  const mac = sys ? macFromSystemId(sys) : null;
  out.push({ id: 'mac', answered: !!mac, text: mac ?? 'the browser hides the address and the band does not give it in its system id either', hex: '' });
  for (const [uuid, value] of Object.entries(info)) {
    const printable = value.length > 0 && Array.from(value).every((b) => b >= 0x20 && b < 0x7f);
    out.push({ id: `dis/${uuid}`, answered: true, text: printable ? String.fromCharCode(...value) : toHex(value), hex: toHex(value) });
  }
  return out;
}
export const identityName = (id: string) => (id === 'mac' ? 'MAC address' : DIS_NAME[id.slice(4)] ?? id);

/** The result of one probe from its reply (null: no reply in time). */
export function probeResult(probe: Probe, reply: Uint8Array | null): ProbeResult {
  if (!reply) return { id: probe.id, answered: false, text: 'no answer', hex: '' };
  const p = reply.subarray(6);
  let words: string;
  try {
    words = probe.read ? probe.read(p) : p.length ? toHex(p) : 'answered without data';
  } catch {
    words = 'the reply cannot be read';
  }
  return { id: probe.id, answered: true, text: words, hex: toHex(p) };
}

/** Rows of the Device Information service that name this one band (the address in the system id, the serial number). */
const PERSONAL = new Set(['dis/2a23', 'dis/2a25']);

/** An identity row as the shared report shows it: the address cut to the maker's part, the band's own numbers left out. */
function shared(r: ProbeResult): string {
  if (r.id === 'mac' && r.answered) return `${r.text.slice(0, 8)}:xx:xx:xx`;
  return PERSONAL.has(r.id) ? 'left out (it names this one band)' : r.text;
}

/**
 * The survey as plain text, for sending to the developers. It is meant for a public issue, so the band's address is cut to its
 * maker's part and the numbers of this one band are left out; the screen still shows them in full.
 */
export function probeReport(results: readonly ProbeResult[]): string {
  const by = new Map(results.map((r) => [r.id, r]));
  let section = '';
  const lines: string[] = [];
  const identity = results.filter((r) => r.id === 'mac' || r.id.startsWith('dis/'));
  if (identity.length) {
    lines.push(`## ${IDENTITY}`);
    for (const r of identity) lines.push(`${r.answered ? '+' : '-'} ${identityName(r.id)}: ${shared(r)}`);
  }
  for (const pr of PROBES) {
    const r = by.get(pr.id);
    if (!r) continue;
    if (pr.section !== section) { section = pr.section; lines.push('', `## ${section}`); }
    lines.push(`${r.answered ? '+' : '-'} ${pr.name} [${pr.id}]: ${r.text}${r.hex ? ` (${r.hex})` : ''}`);
  }
  return lines.join('\n').trim();
}
