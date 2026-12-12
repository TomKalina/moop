// Backup files in the browser: a download, and the browser's file chooser. The phone has files.native.ts with the same exports.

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
