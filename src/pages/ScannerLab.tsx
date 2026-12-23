import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, FlaskConical, Loader2, Play, RotateCcw, Upload, X } from 'lucide-react';
import MobileLayout from '@/components/MobileLayout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { normalizePrompt, parseMetadata, promptPresets, readPromptStream } from '@/lib/prompt-lab';
import ScannerLabReview from '@/components/ScannerLabReview';
import { extractFeatures } from '@/lib/prompt-lab/scoring';

export default function ScannerLab() {
  const [preset, setPreset] = useState<'primary' | 'barcode'>('primary');
  const [prompt, setPrompt] = useState(promptPresets.primary);
  const [description, setDescription] = useState('Яичница: яйца 150 г, сыр 30 г, манная каша 250 г, айран 150 г. Количество соли и рецепт каши неизвестны.');
  const [metadata, setMetadata] = useState('{\n  "user_language": "Russian"\n}');
  const [image, setImage] = useState<string>();
  const [imageError, setImageError] = useState('');
  const [output, setOutput] = useState('');
  const [elapsed, setElapsed] = useState<number>();
  const [testedPrompt, setTestedPrompt] = useState('');
  const [testedContext, setTestedContext] = useState<Record<string, unknown>>({});
  const [runId, setRunId] = useState(0);
  const mutation = useMutation({
    mutationFn: async () => {
      const normalized = normalizePrompt(prompt);
      const context = parseMetadata(metadata);
      if (!description.trim() && !image) throw new Error('Добавьте фото или описание продукта.');
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Войдите в аккаунт для тестирования ИИ. Редактор доступен без входа.');
      setOutput(''); setElapsed(undefined); setTestedPrompt(prompt); setTestedContext(context); setRunId(id => id + 1);
      const started = performance.now();
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/test-scanner-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        body: JSON.stringify({ prompt: normalized, description, image, metadata: context }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Не удалось запустить анализ. Повторите вручную позже.');
      }
      const text = await readPromptStream(response, setOutput);
      setElapsed(Math.round((performance.now() - started) / 1000));
      return text;
    },
    retry: false,
  });
  let result: Record<string, unknown> | undefined;
  if (mutation.isSuccess) {
    try { result = JSON.parse(output); } catch { /* Raw response remains available. */ }
  }
  const features = result && !result.error ? extractFeatures(result) : undefined;
  const selectPreset = (value: 'primary' | 'barcode') => { setPreset(value); setPrompt(promptPresets[value]); };
  const upload = async (file?: File) => {
    setImageError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setImageError('Выберите JPG, PNG или WebP размером до 5 МБ.'); return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.onerror = () => setImageError('Не удалось прочитать фото.');
    reader.readAsDataURL(file);
  };
  return (
    <MobileLayout title="Лаборатория промтов" subtitle="Отдельный тестовый сканер" hideNav headerRight={<FlaskConical className="h-5 w-5 text-primary" />}>
      <div className="min-w-0 space-y-4 py-4">
        <Link to="/scanner" className="inline-flex items-center gap-2 text-sm text-primary"><ArrowLeft className="h-4 w-4" /> Основной сканер</Link>
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed">
          Промты и результаты здесь не меняют основной сканер и не сохраняются в историю или план дня. Редактор и ответ доступны до перезагрузки страницы. Запуск промта использует ИИ и оплачивается из баланса проекта; подтверждение состава выполняет только расчёт v3.
        </div>
        <section className="glass-premium min-w-0 rounded-2xl border border-border p-4 space-y-3">
          <h2 className="font-display text-lg font-bold">1. Промт для проверки</h2>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={preset === 'primary' ? 'default' : 'outline'} className="h-auto min-h-11 whitespace-normal text-xs" disabled={mutation.isPending} onClick={() => selectPreset('primary')}>Фото / текст · v19</Button>
            <Button variant={preset === 'barcode' ? 'default' : 'outline'} className="h-auto min-h-11 whitespace-normal text-xs" disabled={mutation.isPending} onClick={() => selectPreset('barcode')}>Данные штрихкода · v9</Button>
          </div>
          <label htmlFor="lab-prompt" className="block text-sm font-medium">Вставьте или измените промт</label>
          <Textarea id="lab-prompt" value={prompt} onChange={e => setPrompt(e.target.value)} disabled={mutation.isPending} className="min-h-[260px] w-full min-w-0 resize-y font-mono text-xs leading-relaxed" spellCheck={false} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">{prompt.length.toLocaleString('ru-RU')} символов · текст или JSON с role: system</span>
            <Button variant="ghost" size="sm" disabled={mutation.isPending} onClick={() => setPrompt(promptPresets[preset])}><RotateCcw className="mr-2 h-3 w-3" /> Вернуть приложенный промт</Button>
          </div>
        </section>
        <section className="glass-premium min-w-0 rounded-2xl border border-border p-4 space-y-3">
          <h2 className="font-display text-lg font-bold">2. Данные тестового скана</h2>
          <p className="text-xs text-muted-foreground">Для штрихкода вставьте уже известные сведения о продукте и этикетке. Поиск товара по номеру здесь не выполняется.</p>
          <label htmlFor="lab-description" className="block text-sm font-medium">Описание продукта и порции</label>
          <Textarea id="lab-description" value={description} onChange={e => setDescription(e.target.value)} disabled={mutation.isPending} className="min-h-28 resize-y" />
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 p-4 text-sm text-primary">
            <Upload className="h-4 w-4" /> Добавить фото
            <input aria-label="Фото для тестового анализа" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={mutation.isPending} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {imageError && <p role="alert" className="text-sm text-destructive">{imageError}</p>}
          {image && <div className="relative"><img src={image} alt="Фото тестового продукта" className="max-h-52 w-full rounded-xl object-contain" /><Button aria-label="Удалить фото" size="icon" variant="secondary" className="absolute right-1 top-1" disabled={mutation.isPending} onClick={() => setImage(undefined)}><X className="h-4 w-4" /></Button></div>}
          <details>
            <summary className="cursor-pointer text-sm font-medium">Контекст пользователя (JSON)</summary>
            <p className="my-2 text-xs text-muted-foreground">Передаётся только этот контекст. Профиль не подставляется автоматически. Можно добавить user_age, user_weight, user_goal и другие поля промта.</p>
            <label htmlFor="lab-metadata" className="sr-only">Контекст пользователя</label>
            <Textarea id="lab-metadata" value={metadata} onChange={e => setMetadata(e.target.value)} disabled={mutation.isPending} className="min-h-36 font-mono text-xs" />
          </details>
          <p className="text-xs text-muted-foreground">Модель тестирования: GPT-6.1 Sol. Основной сканер использует свою прежнюю модель.</p>
          <Button className="w-full min-h-12 whitespace-normal" disabled={mutation.isPending || !prompt.trim() || (!description.trim() && !image)} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}{mutation.isPending ? 'ИИ анализирует…' : 'Протестировать промт'}
          </Button>
          {mutation.isError && <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{mutation.error.message}<Link to="/auth" className="mt-2 block underline">Открыть вход</Link></div>}
        </section>
        <section className="glass-premium min-w-0 rounded-2xl border border-border p-4 space-y-3" aria-live="polite">
          <h2 className="font-display text-lg font-bold">3. Распознавание ИИ — черновик</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">ИИ определяет состав. Его минуты не являются итоговой оценкой: ниже проверьте ингредиенты и порцию, затем подтвердите независимый расчёт v3 в Lovable Cloud.</p>
          {!output && <p className="text-sm text-muted-foreground">Запустите тест — здесь появится ответ именно на ваш промт.</p>}
          {elapsed !== undefined && <p className="text-xs text-primary">Анализ завершён за {elapsed} с</p>}
          {testedPrompt && prompt !== testedPrompt && <p className="text-xs text-muted-foreground">Промт изменён после запуска. Ответ относится к предыдущей версии.</p>}
          {result && <div className="space-y-2">
            {typeof result.food_name === 'string' && <h3 className="font-semibold break-words">{result.food_name}</h3>}
            <div className="grid grid-cols-2 gap-2 text-sm">
              {typeof result.kcal_est === 'number' && <div className="rounded-xl bg-muted p-3">≈ {result.kcal_est} ккал</div>}
            </div>
          </div>}
          {output && <details open={!mutation.isSuccess}><summary className="text-sm cursor-pointer">Исходный ответ ИИ (не итоговая оценка)</summary><pre data-testid="lab-output" className="mt-2 max-h-[600px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">{result ? JSON.stringify(result, null, 2) : output}</pre></details>}
          {mutation.isSuccess && !result && <p role="alert" className="text-sm text-destructive">Ответ не является корректным JSON. Исходный текст показан выше.</p>}
          {result?.error && <p role="alert" className="text-sm text-destructive">ИИ не смог безопасно распознать продукт. Измените данные или фото; расчёт для этого ответа недоступен.</p>}
          {result && !result.error && !features && <p role="alert" className="text-sm text-destructive">В ответе нет подходящего списка analysis_features.items. Уточните промт и запустите его снова — состав не будет придуман для расчёта.</p>}
        </section>
        {features && <ScannerLabReview key={runId} initial={features} metadata={testedContext} foodName={typeof result.food_name === 'string' ? result.food_name : undefined} />}
      </div>
    </MobileLayout>
  );
}
