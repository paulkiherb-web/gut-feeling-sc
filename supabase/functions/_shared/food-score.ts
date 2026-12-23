import { foodCatalog } from './food-catalog.ts';

export const nutrientKeys = ['kcal', 'protein_g', 'fiber_g', 'produce_g', 'free_sugar_g', 'saturated_g', 'sodium_mg', 'ethanol_g', 'processed_protein_g'] as const;
export type Nutrients = Record<typeof nutrientKeys[number], number>;
export type FoodItem = { key: string; grams: number; ml?: number; estimated?: boolean; name?: string; per100?: Nutrients };
export type FoodFeatures = { policy: string; drink: string; items: FoodItem[] };
export type FoodProfile = { user_sex?: string; user_age?: number; user_weight?: number; user_weight_unit?: string; user_height?: number; user_activity_level?: string; user_goal?: string; day_totals?: { kcal?: number; protein_g?: number; fiber_g?: number }; current_state?: string };
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const roundHalfAway = (n: number) => Math.sign(n) * Math.floor(Math.abs(n) + 0.5);
export function normalizeGoal(goal?: string) {
  const aliases: Record<string, string> = { LOSE_WEIGHT: 'weight_loss', lose_weight: 'weight_loss', gain_muscle: 'muscle_gain', GAIN_MUSCLE: 'muscle_gain', GAIN_WEIGHT: 'gain_weight', MAINTAIN: 'maintain', MORE_ENERGY: 'energy', more_energy: 'energy', DIARY: 'diary' };
  const value = aliases[goal ?? ''] ?? goal;
  return ['weight_loss', 'muscle_gain', 'gain_weight', 'maintain', 'energy', 'diary'].includes(value ?? '') ? value! : 'maintain';
}
export function profileTargets(profile: FoodProfile = {}) {
  const goal = normalizeGoal(profile.user_goal);
  const weight = profile.user_weight ? profile.user_weight * (profile.user_weight_unit === 'lb' ? 0.4536 : 1) : undefined;
  const male = ['male', 'm', 'Мужской'].includes(profile.user_sex ?? '');
  const female = ['female', 'f', 'Женский'].includes(profile.user_sex ?? '');
  const complete = (male || female) && !!weight && !!profile.user_age && !!profile.user_height;
  const activities: Record<string, number> = { low: 1.2, medium: 1.375, high: 1.55, very_high: 1.725 };
  let R = complete ? (10 * weight! + 6.25 * profile.user_height! - 5 * profile.user_age! + (male ? 5 : -161)) * (activities[profile.user_activity_level ?? ''] ?? 1.375) : male ? 2500 : 2000;
  R *= goal === 'weight_loss' ? 0.85 : ['gain_weight', 'muscle_gain'].includes(goal) ? 1.10 : 1;
  const T = weight ? clamp((goal === 'muscle_gain' ? 1.6 : 1.2) * weight / 3, 20, 55) : 30;
  const Pmax = Math.min(26, 20 + ((profile.user_age ?? 0) >= 50 ? 4 : 0) + (goal === 'muscle_gain' ? 4 : 0));
  return { R, T, Pmax, goal, energyDefault: !complete, weightDefault: !weight, ageUnknown: !profile.user_age };
}
export function totalNutrients(items: FoodItem[]): Nutrients {
  const totals = Object.fromEntries(nutrientKeys.map(k => [k, 0])) as Nutrients;
  if (!items.length || items.length > 32) throw new Error('Нужно от 1 до 32 ингредиентов.');
  for (const item of items) {
    if (!Number.isFinite(item.grams) || item.grams <= 0 || (item.ml !== undefined && (!Number.isFinite(item.ml) || item.ml <= 0))) throw new Error('Укажите положительный вес и объём.');
    const special = ['custom', 'zero_beer', 'sugar_water'].includes(item.key);
    const per100 = special ? item.per100 : foodCatalog[item.key as keyof typeof foodCatalog];
    if (!per100 || nutrientKeys.some(k => !Number.isFinite(per100[k]) || per100[k] < 0) || per100.processed_protein_g > per100.protein_g) throw new Error('Неизвестный ингредиент или неполные нутриенты на 100 г / мл.');
    if (item.key === 'zero_beer' && per100.ethanol_g !== 0) throw new Error('Для напитка 0,0% этанол должен быть равен нулю.');
    const scale = (special && item.ml !== undefined ? item.ml : item.grams) / 100;
    for (const key of nutrientKeys) totals[key] += per100[key] * scale;
  }
  const mass = items.reduce((a, b) => a + b.grams, 0);
  if (mass < 1 || mass > 5000) throw new Error('Вес порции должен быть от 1 до 5000 г.');
  if (nutrientKeys.some(key => !Number.isFinite(totals[key]))) throw new Error('Нутриенты выходят за допустимый диапазон чисел.');
  return totals;
}
export function scoreFood(features: FoodFeatures, profile: FoodProfile = {}) {
  if (features.policy !== 'mfk-dose-v3') throw new Error('Для расчёта нужен analysis_features.policy = mfk-dose-v3.');
  const totals = totalNutrients(features.items);
  const targets = profileTargets(profile);
  const { R, T, Pmax, goal } = targets;
  if (R <= 0) throw new Error('Проверьте данные профиля: дневной ориентир должен быть положительным.');
  const e = totals.kcal / R;
  const x = totals.produce_g / 400;
  const q = totals.protein_g - totals.processed_protein_g;
  const protein = totals.kcal > 0 ? Pmax * Math.min(1, q / T) * Math.min(1, (4 * q / totals.kcal) / 0.10) : 0;
  const fiber = Math.min(15, 1.2 * totals.fiber_g);
  const produce = Math.min(15, e > 0 ? 30 * Math.min(x, x * x / e) : 0);
  const sat_allow = 0.10 * totals.kcal / 9;
  const sodium_allow = 1.15 * totals.kcal;
  const penalties = { sugar: (goal === 'energy' ? 0.75 : 0.6) * totals.free_sugar_g, saturated: 1.35 * Math.max(0, totals.saturated_g - sat_allow), sodium: 0.015 * Math.max(0, totals.sodium_mg - sodium_allow), alcohol: 1.5 * totals.ethanol_g };
  let raw = protein + fiber + produce - Object.values(penalties).reduce((a, b) => a + b, 0);
  let goalAdjustment = 0;
  if (goal === 'weight_loss') goalAdjustment = -Math.min(6, 0.02 * Math.max(0, totals.kcal - 0.35 * R));
  if (goal === 'gain_weight' && raw >= -9 && totals.free_sugar_g <= 10) goalAdjustment = Math.min(6, 0.02 * Math.max(0, totals.kcal - 0.25 * R));
  raw += goalAdjustment;
  if (totals.ethanol_g > 0) raw = Math.min(raw, -1.5 * totals.ethanol_g);
  // Standalone rules are allowed only for compatible ingredient sets, never for a mixed meal.
  const all = (keys: string[]) => features.items.every(i => keys.includes(i.key));
  if (totals.ethanol_g === 0 && features.drink === 'water' && all(['water', 'custom']) && totals.kcal === 0 && totals.protein_g === 0 && totals.free_sugar_g === 0) raw = 10 - features.items.filter(i => i.key === 'custom').reduce((sum, i) => sum + i.per100!.sodium_mg * (i.ml ?? i.grams) / 100 * 0.015, 0);
  if (totals.ethanol_g === 0 && features.drink === 'plain_coffee_tea' && all(['coffee', 'decaf', 'tea', 'milk', 'milk2']) && totals.free_sugar_g === 0) raw = 5;
  if (features.drink === 'zero_beer' && all(['zero_beer'])) raw = Math.min(raw, -5);
  const minutes = clamp(roundHalfAway(raw), -40, 40) || 0;
  return { policy: 'mfk-dose-v3', minutes, band: minutes >= 35 ? 'excellent' : minutes >= 10 ? 'good' : minutes >= -9 ? 'moderate' : 'risky', totals, targets, breakdown: { protein, fiber, produce, penalties, sat_allow, sodium_allow, goalAdjustment, raw }, portion_weight_g: features.items.reduce((sum, i) => sum + i.grams, 0) };
}
export type FoodScore = ReturnType<typeof scoreFood>;
export function personalFit(score: FoodScore, profile: FoodProfile) {
  const { totals, targets } = score;
  const share = totals.kcal / targets.R;
  const ratio = (totals.protein_g - totals.processed_protein_g) / targets.T;
  const points = [`Порция: ≈${Math.round(totals.kcal)} ккал — ${Math.round(share * 100)}% дневного ориентира.`, `Белок без переработанного мяса: ${Math.round(totals.protein_g - totals.processed_protein_g)} г при ориентире ${Math.round(targets.T)} г на приём пищи.`, `Клетчатка: ${totals.fiber_g.toFixed(1)} г; овощи и цельные фрукты: ≈${Math.round(totals.produce_g)} г.`];
  let status = 'neutral', headline = 'Состав и порция — в контексте вашей цели';
  const goal = targets.goal;
  if (goal === 'weight_loss') { status = share > 0.35 ? 'works_against' : ratio >= 0.8 ? 'supports' : 'neutral'; headline = share > 0.35 ? 'Порция занимает больше 35% дневного ориентира' : 'Порция укладывается в 35% дневного ориентира'; }
  if (goal === 'muscle_gain') { status = ratio >= 1 ? 'supports' : 'neutral'; headline = ratio >= 1 ? 'Белок достигает ориентира на приём пищи' : 'Белок ниже ориентира для набора мышц'; }
  if (goal === 'gain_weight') { status = totals.free_sugar_g <= 10 && share >= 0.25 && score.minutes >= -9 ? 'supports' : 'neutral'; headline = status === 'supports' ? 'Порция даёт энергию без большого количества свободного сахара' : 'Для набора веса важен итог дня, а не только эта порция'; }
  if (goal === 'energy') { status = totals.free_sugar_g > 10 ? 'works_against' : 'neutral'; headline = totals.free_sugar_g > 10 ? 'В порции больше 10 г свободного сахара' : 'Нет большого количества свободного сахара'; }
  if (goal === 'maintain') { status = ratio >= 0.8 && totals.produce_g >= 100 ? 'supports' : 'neutral'; headline = status === 'supports' ? 'В порции есть белок и овощи / цельные фрукты' : totals.produce_g < 100 ? 'Можно дополнить порцию овощами или цельными фруктами' : 'Смотрите на баланс белка и клетчатки в течение дня'; }
  if (goal === 'diary') headline = 'Факты о порции — без оценки под цель';
  const day = profile.day_totals;
  if (day && day.kcal !== undefined) points.push(`С учётом введённого съеденного за день: ≈${Math.round(day.kcal + totals.kcal)} ккал из ориентира ${Math.round(targets.R)} ккал.`);
  const assumptions = ['Нутриенты — справочные или оценочные, не лабораторное измерение.'];
  if (targets.energyDefault) assumptions.push('Для энергии использовано значение по умолчанию: не хватает данных для Mifflin–St Jeor.');
  if (targets.weightDefault) assumptions.push('Вес не указан: белковый ориентир на приём пищи — 30 г.');
  if (targets.ageUnknown) assumptions.push('Возраст не указан: возрастная поправка не применена.');
  if (!profile.user_goal) assumptions.push('Цель не указана: используется «Поддерживать форму».');
  if (!day || day.kcal === undefined) assumptions.push('Что съедено сегодня, неизвестно. Остаток дневного бюджета не оценивается.');
  assumptions.push('Сон, самочувствие и время тренировки здесь не измеряются. По одному составу нельзя обещать эффект «сейчас».');
  return { status, headline, points, facts: { kcal_share_of_day: share, protein_vs_meal_target: ratio, fiber_g: totals.fiber_g, ...(day?.kcal !== undefined ? { day_kcal_after: day.kcal + totals.kcal } : {}) }, assumptions };
}
