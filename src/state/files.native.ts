// Backup files on the phone: written to the app's cache and handed to the share sheet (Drive, e-mail, Files …), read back from
// a file the owner picks. The browser has files.ts with the same exports.
import { File, Paths } from 'expo-file-system';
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
