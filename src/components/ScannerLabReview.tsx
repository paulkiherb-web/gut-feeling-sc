import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { foodNames, nutrientNames, nutrientKeys, referenceFor, type FoodFeatures, type FoodItem, type FoodScore, type FoodProfile, resizeItem, resizePortion, normalizeGoal } from '@/lib/prompt-lab/scoring';

type Fit = { headline: string; status: string; points: string[]; assumptions: string[] };
const goals: Record<string, string> = { weight_loss: 'Похудеть', muscle_gain: 'Нарастить мышцы', gain_weight: 'Набрать вес', maintain: 'Поддерживать форму', energy: 'Больше энергии', diary: 'Просто дневник' };
export default function ScannerLabReview({ initial, metadata, foodName }: { initial: FoodFeatures; metadata: Record<string, unknown>; foodName?: string }) {
  const [features, setFeatures] = useState(initial);
  const [profile, setProfile] = useState<FoodProfile>(() => ({ ...metadata, user_goal: metadata.user_goal ? normalizeGoal(String(metadata.user_goal)) : undefined } as FoodProfile));
  const [revision, setRevision] = useState(0);
  const [scoredRevision, setScoredRevision] = useState(-1);
  const [portionError, setPortionError] = useState('');
  const [portionDraft, setPortionDraft] = useState<string>();
  const [weightDrafts, setWeightDrafts] = useState<Record<number, string>>({});
  const scoreMutation = useMutation({
    mutationFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Войдите в аккаунт для расчёта.');
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/test-scanner-prompt`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        body: JSON.stringify({ action: 'score', features, metadata: profile }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось рассчитать оценку.');
      return data as { score: FoodScore; personal_fit: Fit };
    },
    onSuccess: () => setScoredRevision(revision), retry: false,
  });
  const change = (next: FoodFeatures) => { setFeatures(next); setRevision(r => r + 1); setPortionError(''); setPortionDraft(undefined); };
  const update = (index: number, patch: Partial<FoodItem>) => change({ ...features, items: features.items.map((item, i) => i === index ? { ...item, ...patch } : item) });
  const updateProfile = (patch: Partial<FoodProfile>) => { setProfile(p => ({ ...p, ...patch })); setRevision(r => r + 1); };
  const totalMass = features.items.reduce((sum, i) => sum + i.grams, 0);
  const applied = scoredRevision === revision ? scoreMutation.data : undefined;
  const inputNumber = (value: string) => value === '' ? undefined : Number(value);
  const updateWeight = (index: number, item: FoodItem, value: string) => {
    const grams = Number(value);
    if (!value || !Number.isFinite(grams) || grams <= 0 || grams > 5000) {
      setWeightDrafts(drafts => ({ ...drafts, [index]: value }));
      setRevision(r => r + 1);
      return;
    }
    setWeightDrafts(drafts => { const next = { ...drafts }; delete next[index]; return next; });
    update(index, { ...resizeItem(item, grams), estimated: false });
  };
  return <section className="glass-premium min-w-0 rounded-2xl border border-primary/30 p-4 space-y-4">
    <h2 className="font-display text-lg font-bold">4. Проверьте состав и порцию</h2>
    {foodName && <p className="font-medium break-words">{foodName}</p>}
    <p className="text-sm text-muted-foreground">ИИ мог ошибиться. Исправьте продукт и граммы, удалите лишнее или добавьте пропущенное. Итоговая оценка появится только после подтверждения.</p>
    <p className="text-xs text-muted-foreground">Другой рецепт: исправьте описание выше и запустите ИИ заново. Для продукта по этикетке можно уточнить все нутриенты ниже; неизвестные значения не считайте измеренными нулями.</p>
    <fieldset disabled={scoreMutation.isPending} className="space-y-3 min-w-0">
      {features.items.map((item, index) => <div key={index} className="rounded-xl border border-border bg-background/50 p-3 space-y-2">
        <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">Ингредиент {index + 1}</span><Button className="ml-auto" variant="ghost" size="icon" aria-label={`Удалить ингредиент ${index + 1}`} onClick={() => { setWeightDrafts({}); change({ ...features, drink: 'none', items: features.items.filter((_, i) => i !== index) }); }}><Trash2 className="h-4 w-4" /></Button></div>
        <Select value={item.key} disabled={scoreMutation.isPending} onValueChange={key => {
          const special = ['custom', 'zero_beer', 'sugar_water'].includes(key);
          const reference = referenceFor(item.key);
          change({ ...features, drink: 'none', items: features.items.map((old, i) => i === index ? { ...old, key, name: foodNames[key], ml: undefined, per100: special ? old.per100 ?? (reference ? { ...reference } : undefined) : undefined } : old) });
        }}>
          <SelectTrigger aria-label={`Продукт ${index + 1}`}><SelectValue placeholder="Выберите продукт" /></SelectTrigger><SelectContent>{Object.entries(foodNames).map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
        </Select>
        <label className="block text-xs">Вес ингредиента {index + 1}, г<Input aria-label={`Вес ингредиента ${index + 1}, г`} type="number" min="0.1" max="5000" step="any" value={weightDrafts[index] ?? (Number.isFinite(item.grams) ? item.grams : '')} onChange={e => updateWeight(index, item, e.target.value)} /></label>
        {weightDrafts[index] !== undefined && <p role="alert" className="text-xs text-destructive">Укажите положительный вес ингредиента до 5000 г.</p>}
        <p className="text-xs text-muted-foreground">{item.estimated ? 'Масса оценена ИИ — уточните при возможности.' : 'Масса указана в данных или исправлена вами.'}</p>
        {['custom', 'zero_beer', 'sugar_water'].includes(item.key) && <details><summary className="text-xs cursor-pointer">Название и нутриенты рецепта / этикетки</summary><div className="mt-2 grid grid-cols-2 gap-2">
          <label className="col-span-2 text-xs">Название<Input aria-label={`Название ингредиента ${index + 1}`} value={item.name ?? ''} onChange={e => update(index, { name: e.target.value })} /></label>
          <label className="col-span-2 text-xs">Объём, мл (только для этикетки на 100 мл)<Input type="number" min="0.1" step="any" aria-label={`Объём ингредиента ${index + 1}, мл`} value={item.ml ?? ''} onChange={e => update(index, { ml: inputNumber(e.target.value) })} /></label>
          <p className="col-span-2 text-xs text-muted-foreground">Все значения на 100 {item.ml ? 'мл' : 'г'}. Пустое поле означает неполные данные — расчёт будет отклонён.</p>
          {nutrientKeys.map(key => <label key={key} className="text-xs">{nutrientNames[key]}<Input aria-label={`${nutrientNames[key]}, ингредиент ${index + 1}`} type="number" min="0" step="any" value={Number.isFinite(item.per100?.[key]) ? item.per100![key] : ''} onChange={e => update(index, { per100: { ...item.per100, [key]: e.target.value === '' ? NaN : Number(e.target.value) } as FoodItem['per100'] })} /></label>)}
        </div></details>}
      </div>)}
      <Button variant="outline" disabled={features.items.length >= 32} onClick={() => change({ ...features, drink: 'none', items: [...features.items, { key: 'broccoli', grams: 100, estimated: false }] })}><Plus className="mr-2 h-4 w-4" />Добавить ингредиент</Button>
      <label className="block text-sm">Общий вес порции, г<Input aria-label="Общий вес порции, г" type="number" min="1" max="5000" step="any" value={portionDraft ?? (Number.isFinite(totalMass) ? Number(totalMass.toFixed(2)) : '')} onChange={e => { setPortionDraft(e.target.value); setPortionError(''); setRevision(r => r + 1); }} /></label>
      <Button variant="outline" disabled={portionDraft === undefined} onClick={() => {
        try { const next = resizePortion(features, Number(portionDraft)); setWeightDrafts({}); change(next); } catch (error) { setPortionError((error as Error).message); }
      }}>Применить вес порции</Button>
      <p className="text-xs text-muted-foreground">Общий вес меняет все ингредиенты пропорционально. Минуты пересчитываются из состава, а не умножаются на вес.</p>
      {portionError && <p role="alert" className="text-sm text-destructive">{portionError}</p>}
      <div><p className="mb-1 text-xs">Тип порции (специальные правила только для отдельных напитков)</p><Select disabled={scoreMutation.isPending} value={features.drink || 'none'} onValueChange={drink => change({ ...features, drink })}><SelectTrigger aria-label="Тип порции"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Блюдо / смешанная порция</SelectItem><SelectItem value="water">Только вода</SelectItem><SelectItem value="plain_coffee_tea">Несладкий кофе / чай</SelectItem><SelectItem value="zero_beer">Только пиво 0,0%</SelectItem></SelectContent></Select></div>
      <details><summary className="cursor-pointer text-sm font-medium">Моя цель и данные для расчёта</summary><div className="mt-3 grid grid-cols-2 gap-3">
        <div className="col-span-2"><p className="mb-1 text-xs">Основная цель</p><Select disabled={scoreMutation.isPending} value={profile.user_goal ?? 'maintain'} onValueChange={user_goal => updateProfile({ user_goal })}><SelectTrigger aria-label="Основная цель"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(goals).map(([k,v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
        <div><p className="mb-1 text-xs">Пол</p><Select disabled={scoreMutation.isPending} value={profile.user_sex ?? 'unknown'} onValueChange={v => updateProfile({ user_sex: v === 'unknown' ? undefined : v })}><SelectTrigger aria-label="Пол для расчёта"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unknown">Не указан</SelectItem><SelectItem value="male">Мужской</SelectItem><SelectItem value="female">Женский</SelectItem></SelectContent></Select></div>
        <label className="text-xs">Возраст<Input aria-label="Возраст для расчёта" type="number" min="18" max="120" value={profile.user_age ?? ''} onChange={e => updateProfile({ user_age: inputNumber(e.target.value) })} /></label>
        <label className="text-xs">Вес, {profile.user_weight_unit === 'lb' ? 'фунты' : 'кг'}<Input aria-label="Вес для расчёта" type="number" min="1" step="any" value={profile.user_weight ?? ''} onChange={e => updateProfile({ user_weight: inputNumber(e.target.value) })} /></label>
        <label className="text-xs">Рост, см<Input aria-label="Рост для расчёта" type="number" min="80" max="250" value={profile.user_height ?? ''} onChange={e => updateProfile({ user_height: inputNumber(e.target.value) })} /></label>
        <div className="col-span-2"><p className="mb-1 text-xs">Активность</p><Select disabled={scoreMutation.isPending} value={profile.user_activity_level ?? 'medium'} onValueChange={user_activity_level => updateProfile({ user_activity_level })}><SelectTrigger aria-label="Активность для расчёта"><SelectValue /></SelectTrigger><SelectContent>{Object.entries({ low: 'Низкая', medium: 'Средняя', high: 'Высокая', very_high: 'Очень высокая' }).map(([k,v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
        <label className="col-span-2 text-xs">Съедено сегодня до этой порции, ккал (если известно)<Input aria-label="Съедено сегодня, ккал" type="number" min="0" value={profile.day_totals?.kcal ?? ''} onChange={e => updateProfile({ day_totals: { ...profile.day_totals, kcal: inputNumber(e.target.value) } })} /></label>
        <p className="col-span-2 text-xs text-muted-foreground">Эти данные используются только в текущем тесте. Профиль и история приложения не изменяются. Пустые поля остаются неизвестными.</p>
      </div></details>
    </fieldset>
    <Button className="w-full min-h-12 whitespace-normal" disabled={scoreMutation.isPending || !features.items.length || !!portionError || portionDraft !== undefined || Object.keys(weightDrafts).length > 0} onClick={() => scoreMutation.mutate()}>{scoreMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}Подтвердить состав и рассчитать v3</Button>
    <p className="text-xs text-muted-foreground">Подтверждение не вызывает ИИ: расчёт выполняется в Lovable Cloud без нового запроса к модели.</p>
    {scoreMutation.isError && <p role="alert" className="text-sm text-destructive">{scoreMutation.error.message}</p>}
    {scoreMutation.data && !applied && <p className="text-sm text-muted-foreground">Данные изменились. Подтвердите состав, чтобы получить новую оценку.</p>}
    {applied && <div data-testid="lab-score" className="space-y-4 border-t border-border pt-4">
      <h2 className="font-display text-lg font-bold">Итоговая оценка v3</h2>
      <div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-primary/10 p-3"><p className="text-xs text-muted-foreground">Индекс для вашей цели</p><p className="text-2xl font-bold">{applied.score.minutes > 0 ? '+' : ''}{applied.score.minutes} мин</p></div><div className="rounded-xl bg-muted p-3"><p className="text-xs text-muted-foreground">Порция</p><p className="font-semibold">≈{Math.round(applied.score.totals.kcal)} ккал · {Math.round(applied.score.portion_weight_g)} г</p></div></div>
      <p className="text-xs text-muted-foreground">Минуты — экспериментальный индекс состава, не прибавка к жизни. Это не медицинская рекомендация.</p>
      <h3 className="font-semibold">Почему это подходит мне сейчас</h3><p className="text-sm font-medium">{applied.personal_fit.headline}</p>
      <ul className="space-y-2 text-sm">{applied.personal_fit.points.map(p => <li key={p}>{p}</li>)}</ul>
      <details><summary className="text-sm cursor-pointer">Как рассчитано и что неизвестно</summary><div className="space-y-2 pt-3 text-xs text-muted-foreground">
        <p>Цель: {goals[applied.score.targets.goal]}. Дневная энергия R: {Math.round(applied.score.targets.R)} ккал. Белок T: {applied.score.targets.T.toFixed(1)} г. Максимальный вклад белка: {applied.score.targets.Pmax}.</p>
        <p>Вклад белка: {applied.score.breakdown.protein.toFixed(2)}; клетчатки: {applied.score.breakdown.fiber.toFixed(2)}; овощей и фруктов: {applied.score.breakdown.produce.toFixed(2)}. Поправка цели: {applied.score.breakdown.goalAdjustment.toFixed(2)}.</p>
        <p>Вычеты: сахар {applied.score.breakdown.penalties.sugar.toFixed(2)}, насыщенные жиры сверх допуска {applied.score.breakdown.penalties.saturated.toFixed(2)}, натрий сверх допуска {applied.score.breakdown.penalties.sodium.toFixed(2)}, алкоголь {applied.score.breakdown.penalties.alcohol.toFixed(2)}.</p>
        <p>Допуск на порцию: насыщенные жиры {applied.score.breakdown.sat_allow.toFixed(1)} г, натрий {Math.round(applied.score.breakdown.sodium_allow)} мг. Округление один раз, предел ±40.</p>
        {applied.personal_fit.assumptions.map(p => <p key={p}>{p}</p>)}
      </div></details>
    </div>}
  </section>;
}
