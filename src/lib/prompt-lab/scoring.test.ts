import { describe, it, expect } from 'vitest';
import { scoreFood, profileTargets, roundHalfAway, personalFit, type FoodFeatures, type FoodProfile, type Nutrients } from '../../../supabase/functions/_shared/food-score';
import { resizePortion, resizeItem, extractFeatures } from './scoring';
const features = (items: FoodFeatures['items'], drink = 'none'): FoodFeatures => ({ policy: 'mfk-dose-v3', drink, items });
const nutrients = (patch: Partial<Nutrients> = {}): Nutrients => ({ kcal: 0, protein_g: 0, fiber_g: 0, produce_g: 0, free_sugar_g: 0, saturated_g: 0, sodium_mg: 0, ethanol_g: 0, processed_protein_g: 0, ...patch });
const custom = (patch: Partial<Nutrients>) => features([{ key: 'custom', grams: 100, per100: nutrients(patch) }]);
const man: FoodProfile = { user_sex: 'male', user_age: 55, user_weight: 80, user_height: 178, user_activity_level: 'medium', user_goal: 'maintain' };
describe('independent mfk-dose-v3', () => {
  it('uses defaults without guessing missing personal fields', () => {
    expect(profileTargets({})).toMatchObject({ R: 2000, T: 30, Pmax: 20, goal: 'maintain', energyDefault: true });
    expect(profileTargets({ user_sex: 'male' }).R).toBe(2500);
    expect(profileTargets({ user_sex: 'female', user_goal: 'weight_loss' }).R).toBe(1700);
  });
  it('computes personal energy with sex, age, height, activity and goal', () => {
    // (10*80 + 6.25*178 - 5*55 + 5) * 1.375 = 2258.4375.
    expect(profileTargets(man).R).toBe(2258.4375);
    expect(profileTargets({ ...man, user_goal: 'weight_loss' }).R).toBeCloseTo(1919.671875);
    expect(profileTargets({ ...man, user_goal: 'gain_weight' }).R).toBeCloseTo(2484.28125);
    expect(profileTargets({ ...man, user_activity_level: 'high' }).R).toBeCloseTo(2545.875);
    expect(profileTargets({ ...man, user_sex: 'female' }).R).toBe(2030.1875);
  });
  it('computes protein targets, pounds, age and muscle caps', () => {
    expect(profileTargets(man)).toMatchObject({ T: 32, Pmax: 24 });
    expect(profileTargets({ ...man, user_goal: 'muscle_gain' }).T).toBeCloseTo(42.6666667);
    expect(profileTargets({ ...man, user_goal: 'muscle_gain' }).Pmax).toBe(26);
    expect(profileTargets({ user_weight: 10 }).T).toBe(20);
    expect(profileTargets({ user_weight: 300 }).T).toBe(55);
    expect(profileTargets({ user_weight: 100, user_weight_unit: 'lb' }).T).toBe(20);
  });
  it('does not reward processed protein and guards low protein density', () => {
    expect(scoreFood(custom({ kcal: 1000, protein_g: 5 })).breakdown.protein).toBeCloseTo(2/3);
    expect(scoreFood(custom({ kcal: 300, protein_g: 30, processed_protein_g: 30 })).breakdown.protein).toBe(0);
    expect(scoreFood(custom({ protein_g: 30 })).breakdown.protein).toBe(0);
  });
  it('penalizes saturated fat and sodium only above the serving allowances', () => {
    const within = scoreFood(custom({ kcal: 900, saturated_g: 10, sodium_mg: 1035 }));
    expect(within.breakdown.penalties).toMatchObject({ saturated: 0, sodium: 0 });
    const over = scoreFood(custom({ kcal: 900, saturated_g: 12, sodium_mg: 1135 }));
    expect(over.breakdown.penalties.saturated).toBeCloseTo(2.7);
    expect(over.breakdown.penalties.sodium).toBeCloseTo(1.5);
  });
  it('aggregates before applying caps and allowances once', () => {
    const whole = scoreFood(custom({ kcal: 400, fiber_g: 40, protein_g: 30, produce_g: 400, saturated_g: 10, sodium_mg: 800 }));
    const split = scoreFood(features([{ key: 'custom', grams: 50, per100: nutrients({ kcal: 400, fiber_g: 40, protein_g: 30, produce_g: 400, saturated_g: 10, sodium_mg: 800 }) }, { key: 'custom', grams: 50, per100: nutrients({ kcal: 400, fiber_g: 40, protein_g: 30, produce_g: 400, saturated_g: 10, sodium_mg: 800 }) }]));
    expect(split).toEqual(whole);
    expect(whole.breakdown.fiber).toBe(15);
    expect(whole.breakdown.produce).toBe(15);
  });
  it('uses stronger free-sugar penalty for energy, not total carbohydrates', () => {
    const f = custom({ kcal: 400, free_sugar_g: 10 });
    expect(scoreFood(f).breakdown.penalties.sugar).toBe(6);
    expect(scoreFood(f, { user_goal: 'energy' }).breakdown.penalties.sugar).toBe(7.5);
  });
  it('limits weight-loss penalty and healthy weight-gain bonus to six', () => {
    expect(scoreFood(custom({ kcal: 1200 }), { user_goal: 'weight_loss' }).breakdown.goalAdjustment).toBe(-6);
    expect(scoreFood(custom({ kcal: 1000, protein_g: 30 }), { user_goal: 'gain_weight' }).breakdown.goalAdjustment).toBe(6);
    expect(scoreFood(custom({ kcal: 1000, free_sugar_g: 11 }), { user_goal: 'gain_weight' }).breakdown.goalAdjustment).toBe(0);
    expect(scoreFood(custom({ kcal: 1000, sodium_mg: 5000 }), { user_goal: 'gain_weight' }).breakdown.goalAdjustment).toBe(0);
  });
  it('never offsets alcohol with positive food credits', () => {
    expect(scoreFood(custom({ kcal: 500, protein_g: 50, fiber_g: 50, produce_g: 400, ethanol_g: 10 })).minutes).toBe(-15);
  });
  it('keeps standalone water, coffee and zero-beer rules, never bonuses in a mixed meal', () => {
    expect(scoreFood(features([{ key: 'water', grams: 250 }], 'water')).minutes).toBe(10);
    expect(scoreFood(features([{ key: 'coffee', grams: 150 }, { key: 'milk', grams: 30 }], 'plain_coffee_tea')).minutes).toBe(5);
    expect(scoreFood(features([{ key: 'zero_beer', grams: 330, per100: nutrients({ kcal: 25 }) }], 'zero_beer')).minutes).toBe(-5);
    const mixed = [{ key: 'water', grams: 250 }, { key: 'chicken', grams: 150 }];
    expect(scoreFood(features(mixed, 'water')).minutes).toBe(scoreFood(features(mixed)).minutes);
    expect(scoreFood(features([{ key: 'custom', grams: 200, per100: nutrients({ sodium_mg: 100 }) }], 'water')).minutes).toBe(7);
  });
  it('uses ml exactly once for custom labels and sugar_water', () => {
    const score = scoreFood(features([{ key: 'sugar_water', grams: 220, ml: 200, per100: nutrients({ kcal: 40, free_sugar_g: 10 }) }]));
    expect(score.totals.kcal).toBe(80); expect(score.totals.free_sugar_g).toBe(20); expect(score.minutes).toBe(-12);
  });
  it('rounds halves away from zero and caps both ends at forty', () => {
    expect(roundHalfAway(1.5)).toBe(2); expect(roundHalfAway(-1.5)).toBe(-2);
    expect(scoreFood(custom({ kcal: 400, protein_g: 50, fiber_g: 50, produce_g: 400 })).minutes).toBe(40);
    expect(scoreFood(custom({ kcal: 400, free_sugar_g: 200 })).minutes).toBe(-40);
  });
  it('checks explicit salad composition and the catalog-based cottage control from the spec', () => {
    const chickenSalad = features([{ key: 'chicken', grams: 150 }, { key: 'cucumber', grams: 100 }, { key: 'tomato', grams: 100 }, { key: 'olive_oil', grams: 10 }]);
    // For cucumber 100 + tomato 100, fiber=1.7g. Credit=20+2.04+15=37.04.
    // The spec's unnamed "salad" is an estimated recipe, not this exact composition.
    expect(scoreFood(chickenSalad).minutes).toBe(37);
    expect(scoreFood(chickenSalad, man).minutes).toBe(40);
    expect(scoreFood(features([{ key: 'cottage', grams: 200 }])).minutes).toBe(7);
    expect(scoreFood(features([{ key: 'cottage', grams: 200 }]), man).minutes).toBe(8);
    expect(scoreFood(features([{ key: 'cottage', grams: 200 }]), { ...man, user_goal: 'muscle_gain' }).minutes).toBe(5);
  });
  it('rejects missing custom nutrients, invalid mass, unknown keys and processed protein above total', () => {
    expect(() => scoreFood(features([]))).toThrow();
    expect(() => scoreFood(features([{ key: 'invented', grams: 100 }]))).toThrow();
    expect(() => scoreFood(features([{ key: 'custom', grams: 100 }]))).toThrow();
    expect(() => scoreFood(features([{ key: 'chicken', grams: -1 }]))).toThrow();
    expect(() => scoreFood(custom({ protein_g: 2, processed_protein_g: 3 }))).toThrow();
    expect(() => scoreFood(features([{ key: 'zero_beer', grams: 100, per100: nutrients({ ethanol_g: 2 }) }], 'zero_beer'))).toThrow();
  });
  it('maps old goal names and ignores secondary goals for minutes', () => {
    expect(profileTargets({ user_goal: 'LOSE_WEIGHT' }).goal).toBe('weight_loss');
    const food = features([{ key: 'chicken', grams: 150 }]);
    expect(scoreFood(food, { ...man, secondary_goals: ['skin'] } as FoodProfile).minutes).toBe(scoreFood(food, man).minutes);
  });
  it('personal facts are computed from confirmed composition and only known day totals', () => {
    const score = scoreFood(features([{ key: 'chicken', grams: 150 }]), man);
    const fit = personalFit(score, { ...man, day_totals: { kcal: 600 } });
    expect(fit.facts.kcal_share_of_day).toBeCloseTo(247.5/2258.4375);
    expect(fit.facts.day_kcal_after).toBe(847.5);
    expect(personalFit(score, {}).facts).not.toHaveProperty('day_kcal_after');
    expect(personalFit(score, { user_goal: 'diary' }).status).toBe('neutral');
  });
  it('changes grams and ml together without multiplying old minutes', () => {
    const f = features([{ key: 'sugar_water', grams: 220, ml: 200, per100: nutrients({ kcal: 40, free_sugar_g: 10 }) }]);
    const resized = resizePortion(f, 110);
    expect(resized.items[0]).toMatchObject({ grams: 110, ml: 100 });
    expect(scoreFood(resized).minutes).toBe(-6);
    expect(resizeItem(f.items[0], 440).ml).toBe(400);
    const protein = features([{ key: 'chicken', grams: 150 }]);
    expect(scoreFood(resizePortion(protein, 300)).minutes).not.toBe(scoreFood(protein).minutes * 2);
    expect(() => resizePortion(f, 0)).toThrow();
  });
  it('never fabricates ingredients for malformed or refusal results', () => {
    expect(extractFeatures({ error: 'bad' })).toBeUndefined();
    expect(extractFeatures({ analysis_features: { items: [null] } })).toBeUndefined();
    expect(extractFeatures({ analysis_features: { items: [{ key: 'egg', grams: '100' }] } })).toBeUndefined();
  });
});
