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

/** The provider's answer had no text: `length` when the model spent its whole budget (on thinking, mostly). */
export class EmptyAnswer extends Error {
  readonly reason: string | null;
  constructor(reason: string | null) { super(`empty answer${reason ? ` (${reason})` : ''}`); this.reason = reason; }
}

type Part = { type?: string; text?: string };
type Completion = {
  error?: { message?: string };
  choices?: { finish_reason?: string | null; message?: { content?: string | Part[] | null } }[];
};

/** Sends the conversation (apiMessages in chat.ts) and returns the answer's text. */
export async function askAi(s: AiSettings, messages: { role: string; content: string }[]): Promise<string> {
  const openRouter = isOpenRouter(s.baseUrl);
  const res = await fetch(`${s.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${s.apiKey}`,
      // OpenRouter shows the app in the owner's usage list; other providers ignore these
      'HTTP-Referer': 'https://moop.kaln.cz',
      'X-Title': 'MOOP',
    },
    body: JSON.stringify({
      model: s.model,
      // room for a "thinking" model's reasoning as well as the answer: "openrouter/auto" often picks one, and with a small
      // budget it thought until the limit and answered nothing
      max_tokens: 4000,
      // OpenRouter only (other providers may refuse an unknown field): keep the thinking short
      ...(openRouter ? { reasoning: { effort: 'low' } } : {}),
      messages,
    }),
  });
  const body = (await res.json().catch(() => null)) as Completion | null;
  if (!res.ok || body?.error) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  const choice = body?.choices?.[0];
  const content = choice?.message?.content;
  // a plain string, or (some providers) a list of parts
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => p.text ?? '').join('') : '';
  if (!text.trim()) throw new EmptyAnswer(choice?.finish_reason ?? null);
  return text.trim();
}
