import primary from './primary.json';
import barcode from './barcode.json';

export const promptPresets = { primary: JSON.stringify(primary, null, 2), barcode: JSON.stringify(barcode, null, 2) };

/** A pasted message array is a template, not executable code. */
export function normalizePrompt(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Вставьте промт для проверки.');
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return trimmed.split('{{user_language}}').join('Russian');
  let parsed: unknown;
  try { parsed = JSON.parse(trimmed); } catch { throw new Error('Проверьте JSON промта: он содержит ошибку.'); }
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  const systems = messages.filter((m): m is { role: string; content: string } =>
    typeof m === 'object' && m !== null && 'role' in m && m.role === 'system' && 'content' in m && typeof m.content === 'string');
  if (!systems.length) throw new Error('В JSON нужен блок role: system с текстом content.');
  return systems.map(m => m.content).join('\n\n').split('{{user_language}}').join('Russian');
}

export function parseMetadata(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Контекст должен быть JSON-объектом.');
  return parsed as Record<string, unknown>;
}

export async function readPromptStream(response: Response, onText: (text: string) => void): Promise<string> {
  if (!response.body) throw new Error('ИИ не вернул поток ответа.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', text = '', completed = false;
  const consume = (frame: string) => {
    const data = frame.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    const event = JSON.parse(data);
    if (event.type === 'response.output_text.delta') { text += event.delta; onText(text); }
    if (event.type === 'response.completed') completed = true;
    if (['response.failed', 'response.incomplete', 'error', 'gateway.error', 'response.refusal.delta'].includes(event.type)) {
      throw new Error('ИИ не завершил анализ. Частичный ответ сохранён; повторный запуск — только вручную.');
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) { consume(buffer.slice(0, end)); buffer = buffer.slice(end + 2); }
      if (done) break;
    }
    if (buffer.trim()) consume(buffer);
    if (!completed || !text.trim()) throw new Error('Ответ оборвался или оказался пустым. Автоматический повтор отключён.');
    return text;
  } finally { reader.releaseLock(); }
}
