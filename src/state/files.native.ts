// Backup files on the phone: written to the app's cache and handed to the share sheet (Drive, e-mail, Files …), read back from
// a file the owner picks. The browser has files.ts with the same exports.
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { shareAsync } from 'expo-sharing';

export async function saveFile(name: string, text: string, mimeType = 'application/json') {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  await shareAsync(file.uri, { mimeType, dialogTitle: name });
}

/** The text of a file the owner picks, or null if they cancel. */
export async function pickFile(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled || !picked.result) return null;
  return picked.result.text();
}

/** The bytes of a file the owner picks (a firmware zip), or null if they cancel. */
export async function pickBinary(): Promise<Uint8Array | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/zip', 'application/octet-stream', '*/*'] });
  if (picked.canceled || !picked.result) return null;
  return picked.result.bytes();
}

// Android passes shared text through a buffer of about 1 MB; a longer text goes as a file, which ChatGPT, Claude and the
// others take as an attachment
const TEXT_MAX = 50_000;

/** Text to the system share sheet, where the owner picks the app (ChatGPT, Claude, e-mail …). 'shared', or 'copied' where
 * there is no share sheet (web without it). */
export async function shareText(name: string, text: string): Promise<'shared' | 'copied'> {
  if (text.length > TEXT_MAX) await saveFile(name, text, 'text/plain');
  else await Share.share({ message: text, title: name });
  return 'shared';
}
