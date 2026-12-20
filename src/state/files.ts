// Backup files in the browser: a download, and the browser's file chooser; text shared through the browser's share sheet.
// The phone has files.native.ts with the same exports.
import { setStringAsync } from 'expo-clipboard';

export async function saveFile(name: string, text: string, mimeType = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The text of a file the owner picks, or null if they cancel. */
export function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json,text/plain';
    input.onchange = () => { const f = input.files?.[0]; if (f) void f.text().then(resolve); else resolve(null); };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** The bytes of a file the owner picks (a firmware zip), or null if they cancel. */
export function pickBinary(): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    input.onchange = () => { const f = input.files?.[0]; if (f) void f.arrayBuffer().then((b) => resolve(new Uint8Array(b))); else resolve(null); };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Text to the browser's share sheet where it has one (phones, some desktops), else to the clipboard. */
export async function shareText(name: string, text: string): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title: name, text });
      return 'shared';
    } catch (e) {
      // the owner closed the sheet
      if (e instanceof Error && e.name === 'AbortError') return 'shared';
    }
  }
  await setStringAsync(text);
  return 'copied';
}
