// The call to the owner's own AI provider: any service with an OpenAI-style chat API (OpenRouter by default). The only network
// request MOOP makes, and only when the owner has set a key and taps a button.

export type AiSettings = { baseUrl: string; apiKey: string; model: string };

export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
/** OpenRouter picks the model for the question (paid from the owner's credit); 'openrouter/free' keeps to its free models; any model of the provider can be named. */
export const DEFAULT_MODEL = 'openrouter/auto';
export const isOpenRouter = (baseUrl: string) => /openrouter\.ai/i.test(baseUrl);

/**
 * Checks the key without sending any data: OpenRouter's /key (which also tells the spending limit), /models for other providers.
 * Returns null when the key works, else the provider's message.
 */
export async function checkKey(s: Pick<AiSettings, 'baseUrl' | 'apiKey'>): Promise<string | null> {
  const base = s.baseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/${isOpenRouter(base) ? 'key' : 'models'}`, { headers: { authorization: `Bearer ${s.apiKey.trim()}` } });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `HTTP ${res.status}`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export async function askAi(s: AiSettings, system: string, user: string): Promise<string> {
  const res = await fetch(`${s.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${s.apiKey}`,
      // OpenRouter shows the app in the owner's usage list; other providers ignore these
      'HTTP-Referer': 'https://moop.kaln.cz',
      'X-Title': 'MOOP',
    },
    body: JSON.stringify({ model: s.model, max_tokens: 700, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  const body = (await res.json().catch(() => null)) as { error?: { message?: string }; choices?: { message?: { content?: string } }[] } | null;
  if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  const text = body?.choices?.[0]?.message?.content;
  if (!text) throw new Error('The provider gave no answer.');
  return text.trim();
}
