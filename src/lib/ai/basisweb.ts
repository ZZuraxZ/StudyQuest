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
      throw new Error('provider_request_failed');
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
    const payload = record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!Array.isArray(payload.choices) || payload.choices.length !== 1) throw new Error('invalid_provider_response');
    const choice = record(payload.choices[0]);
    const { content } = record(choice.message);
    if (choice.finish_reason !== 'stop' || typeof content !== 'string') throw new Error('incomplete_generation');
    return JSON.parse(content) as unknown;
  };
}
