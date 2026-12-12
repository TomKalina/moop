// The call to the owner's own AI provider: any service with an OpenAI-style chat API (OpenRouter by default). The only network
// request MOOP makes, and only when the owner has set a key and taps a button.

export type AiSettings = { baseUrl: string; apiKey: string; model: string };

export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
/** OpenRouter's router picks a model by itself; the owner can name any model of their provider instead. */
export const DEFAULT_MODEL = 'openrouter/auto';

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
