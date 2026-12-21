import { describe, expect, it } from 'vitest';
import { normalizePrompt, parseMetadata, promptPresets, readPromptStream } from './index';

describe('isolated prompt lab', () => {
  it('loads the supplied v19 unchanged except language substitution for inference', () => {
    const messages = JSON.parse(promptPresets.primary);
    expect(normalizePrompt(promptPresets.primary)).toBe(messages[0].content.split('{{user_language}}').join('Russian'));
    expect(normalizePrompt(promptPresets.primary)).toContain('mfk-dose-v3');
  });
  it('loads the barcode template independently', () => {
    expect(normalizePrompt(promptPresets.barcode)).toContain('sugar_water');
    expect(promptPresets.barcode).not.toBe(promptPresets.primary);
  });
  it('allows edited plain text and rejects malformed templates', () => {
    expect(normalizePrompt(' Мой новый промт ')).toBe('Мой новый промт');
    expect(normalizePrompt('Reply in {{user_language}}')).toBe('Reply in Russian');
    expect(() => normalizePrompt('[broken')).toThrow();
    expect(() => normalizePrompt('[{"role":"user","content":"test"}]')).toThrow();
    expect(() => normalizePrompt('')).toThrow();
  });
  it('does not invent profile metadata', () => {
    expect(parseMetadata('{}')).toEqual({});
    expect(() => parseMetadata('[]')).toThrow();
  });
  it('reads split streaming JSON and requires successful completion', async () => {
    const sse = 'data: {"type":"response.output_text.delta","delta":"{\\"food_name\\":\\"Яйца\\"}"}\n\ndata: {"type":"response.completed"}\n\n';
    const bytes = new TextEncoder().encode(sse);
    const response = new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 80)); c.enqueue(bytes.slice(80)); c.close(); } }));
    expect(await readPromptStream(response, () => {})).toBe('{"food_name":"Яйца"}');
    await expect(readPromptStream(new Response('data: {"type":"response.failed"}\n\n'), () => {})).rejects.toThrow();
    await expect(readPromptStream(new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n'), () => {})).rejects.toThrow();
  });
});
