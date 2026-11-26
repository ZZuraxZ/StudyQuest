import { buildMessages, record, type LessonSource } from './generation.ts';

export const BASISWEB_MODEL = 'claude-sonnet-5.5';
export const OUTPUT_TOKENS = 4096;

export function basisWebProvider(endpoint: string, apiKey: string, request = fetch) {
  const url = new URL(endpoint);
  if (url.origin !== 'https://api.basisweb.ru' || url.username || url.password || url.search || url.hash ||
      !url.pathname.endsWith('/chat/completions') || !apiKey.trim()) throw new Error('invalid_provider_config');

  return async (source: LessonSource) => {
    const response = await request(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: BASISWEB_MODEL, max_tokens: OUTPUT_TOKENS, messages: buildMessages(source) }),
      signal: AbortSignal.timeout(60_000),
      redirect: 'error',
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`provider_http_${response.status}`);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 128_000) throw new Error('provider_response_too_large');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
    let payload: Record<string, unknown>;
    try {
      payload = record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    } catch {
      throw new Error('invalid_provider_response');
    }
    if (!Array.isArray(payload.choices) || payload.choices.length !== 1) throw new Error('invalid_provider_response');
    const choice = record(payload.choices[0]);
    const { content } = record(choice.message);
    if (choice.finish_reason === 'length') throw new Error('output_token_limit');
    if (choice.finish_reason !== 'stop' || typeof content !== 'string') throw new Error('incomplete_generation');
    const text = content.trim();
    const fenced = /^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/iu.exec(text);
    try {
      return JSON.parse(fenced?.[1] ?? text) as unknown;
    } catch {
      throw new Error('invalid_model_json');
    }
  };
}
