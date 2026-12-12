// The owner's AI settings: provider address and model in the app's storage, the key in the keystore (state/secret).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { type AiSettings, DEFAULT_BASE_URL, DEFAULT_MODEL } from '../ai/client.ts';
import { getSecret, setSecret } from './secret';

const KEY = 'moop-ai';
const SECRET = 'moop-ai-key';

export async function loadAi(): Promise<AiSettings> {
  const saved = JSON.parse((await AsyncStorage.getItem(KEY).catch(() => null)) ?? '{}') as Partial<AiSettings>;
  return { baseUrl: saved.baseUrl || DEFAULT_BASE_URL, model: saved.model || DEFAULT_MODEL, apiKey: (await getSecret(SECRET).catch(() => null)) ?? '' };
}

export async function saveAi(s: AiSettings) {
  await AsyncStorage.setItem(KEY, JSON.stringify({ baseUrl: s.baseUrl.trim(), model: s.model.trim() }));
  await setSecret(SECRET, s.apiKey.trim());
}

/** Forgets the key (the provider address and model stay). */
export const forgetAiKey = () => setSecret(SECRET, '');
