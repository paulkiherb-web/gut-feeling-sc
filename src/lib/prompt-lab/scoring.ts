import { foodCatalog } from '../../../supabase/functions/_shared/food-catalog';
export { nutrientKeys } from '../../../supabase/functions/_shared/food-score';
export type { FoodItem, FoodFeatures, FoodScore, FoodProfile, Nutrients } from '../../../supabase/functions/_shared/food-score';
import type { FoodFeatures } from '../../../supabase/functions/_shared/food-score';
export const foodNames: Record<string, string> = {
  honey: 'Мёд', sugar: 'Сахар', orange_juice: 'Апельсиновый сок', apple_juice: 'Яблочный сок', cola: 'Кола', water: 'Вода', coffee: 'Кофе', decaf: 'Кофе без кофеина', tea: 'Чай', beer: 'Пиво', wine: 'Вино', vodka: 'Водка', milk: 'Молоко', milk2: 'Молоко 2%', yogurt: 'Йогурт', greek_yogurt: 'Греческий йогурт', cottage: 'Творог', cheddar: 'Твёрдый сыр', butter: 'Сливочное масло', olive_oil: 'Оливковое масло', rice: 'Рис варёный', salted_rice: 'Рис с солью', brown_rice: 'Бурый рис', quinoa: 'Киноа', buckwheat: 'Гречка', porridge: 'Овсяная каша', pasta: 'Макароны', potato: 'Картофель', popcorn: 'Попкорн', lentils: 'Чечевица', beans: 'Фасоль', chickpeas: 'Нут', tofu: 'Тофу', egg: 'Яйцо', shrimp: 'Креветки', shrimp_additives: 'Креветки с добавками', salmon: 'Лосось', smoked_salmon: 'Копчёный лосось', tuna: 'Тунец', tuna_unsalted: 'Тунец без соли', chicken: 'Курица', soy: 'Соевый соус', salt: 'Соль', walnuts: 'Грецкие орехи', almonds: 'Миндаль', seeds: 'Семечки', apple: 'Яблоко', banana: 'Банан', orange: 'Апельсин', blueberries: 'Черника', raspberries: 'Малина', strawberries: 'Клубника', grapes: 'Виноград', avocado: 'Авокадо', cucumber: 'Огурец', tomato: 'Помидор', broccoli: 'Брокколи', carrot: 'Морковь', cabbage: 'Капуста', spinach: 'Шпинат', pepper: 'Перец', lettuce: 'Листовой салат', ice_cream_cup: 'Мороженое в вафельном стаканчике', custom: 'Другой продукт / рецепт', zero_beer: 'Пиво 0,0%', sugar_water: 'Напиток по этикетке',
};
export const nutrientNames: Record<string, string> = { kcal: 'Ккал', protein_g: 'Белок, г', fiber_g: 'Клетчатка, г', produce_g: 'Овощи и фрукты, г', free_sugar_g: 'Свободный сахар, г', saturated_g: 'Насыщенные жиры, г', sodium_mg: 'Натрий, мг', ethanol_g: 'Этанол, г', processed_protein_g: 'Белок переработанного мяса, г' };
export function extractFeatures(result: Record<string, unknown>): FoodFeatures | undefined {
  const f = result.analysis_features;
  if (!f || typeof f !== 'object' || !('items' in f) || !Array.isArray(f.items) || !f.items.length) return undefined;
  // Server validation remains authoritative; preserve malformed values so errors cannot silently become zero.
  return structuredClone(f) as FoodFeatures;
}
export function referenceFor(key: string) { return foodCatalog[key as keyof typeof foodCatalog]; }
