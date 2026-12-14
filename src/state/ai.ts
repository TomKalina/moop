// The owner's AI settings: provider address and model in the app's storage, the key in the keystore (state/secret).
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ChatMessage } from '../ai/chat.ts';
import { type AiShare, DEFAULT_SHARE } from '../ai/context.ts';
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

// The conversation, on this device only; "Delete the conversation" in the settings removes it.
const CHAT = 'moop-ai-chat';
const KEEP = 60;
export async function loadChat(): Promise<ChatMessage[]> {
  try { return JSON.parse((await AsyncStorage.getItem(CHAT)) ?? '[]') as ChatMessage[]; } catch { return []; }
}
export const saveChat = (messages: ChatMessage[]) => AsyncStorage.setItem(CHAT, JSON.stringify(messages.slice(-KEEP))).catch(() => {});
export const clearChat = () => AsyncStorage.removeItem(CHAT).catch(() => {});

/** What the owner tells the assistant about themselves; sent with every question, kept on this device. */
export type AiAbout = { goal: string; health: string; routine: string; style: 'short' | 'detailed' | 'coach'; notes?: string[] };
const ABOUT = 'moop-ai-about';
export const emptyAbout = (): AiAbout => ({ goal: '', health: '', routine: '', style: 'short' });
export async function loadAbout(): Promise<AiAbout> {
  try { return { ...emptyAbout(), ...(JSON.parse((await AsyncStorage.getItem(ABOUT)) ?? '{}') as Partial<AiAbout>) }; } catch { return emptyAbout(); }
}
export const saveAbout = (a: AiAbout) => AsyncStorage.setItem(ABOUT, JSON.stringify(a)).catch(() => {});

/** What the owner lets the assistant have (ai/context.ts); kept on this device. */
const SHARE = 'moop-ai-share';
export async function loadShare(): Promise<AiShare> {
  try { return { ...DEFAULT_SHARE, ...(JSON.parse((await AsyncStorage.getItem(SHARE)) ?? '{}') as Partial<AiShare>) }; } catch { return DEFAULT_SHARE; }
}
export const saveShare = (s: AiShare) => AsyncStorage.setItem(SHARE, JSON.stringify(s)).catch(() => {});
