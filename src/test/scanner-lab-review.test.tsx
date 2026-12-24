import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ScannerLabReview from '@/components/ScannerLabReview';
import { scoreFood, personalFit, type FoodFeatures } from '../../supabase/functions/_shared/food-score';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'unit-test-session' } } })) } } }));
const initial: FoodFeatures = { policy: 'mfk-dose-v3', drink: 'none', items: [{ key: 'custom', grams: 220, ml: 200, per100: { kcal: 40, protein_g: 0, fiber_g: 0, produce_g: 0, free_sugar_g: 10, saturated_g: 0, sodium_mg: 0, ethanol_g: 0, processed_protein_g: 0 } }] };
const setup = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><ScannerLabReview initial={initial} metadata={{}} /></QueryClientProvider>);
afterEach(() => vi.unstubAllGlobals());
describe('laboratory confirmation and correction rules', () => {
  it('does not score before confirmation and preserves the ml ratio while clearing and correcting grams', async () => {
    const requests: FoodFeatures[] = [];
    const fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(init.body); requests.push(body.features);
      const score = scoreFood(body.features, body.metadata);
      return new Response(JSON.stringify({ score, personal_fit: personalFit(score, body.metadata) }));
    });
    vi.stubGlobal('fetch', fetch);
    setup();
    expect(fetch).not.toHaveBeenCalled();
    const weight = screen.getByLabelText('Вес ингредиента 1, г', { exact: true });
    fireEvent.change(weight, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Подтвердить состав и рассчитать v3' })).toBeDisabled();
    fireEvent.change(weight, { target: { value: '110' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить состав и рассчитать v3' }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].items[0]).toMatchObject({ grams: 110, ml: 100 });
    await screen.findByTestId('lab-score');
    fireEvent.change(weight, { target: { value: '220' } });
    expect(screen.queryByTestId('lab-score')).not.toBeInTheDocument();
  });
  it('blocks nonpositive grams, then applies total portion mass to all ingredients before confirmation', async () => {
    const requests: FoodFeatures[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const body = JSON.parse(init.body); requests.push(body.features);
      const score = scoreFood(body.features);
      return new Response(JSON.stringify({ score, personal_fit: personalFit(score, {}) }));
    }));
    setup();
    fireEvent.change(screen.getByLabelText('Вес ингредиента 1, г', { exact: true }), { target: { value: '-1' } });
    expect(screen.getByRole('button', { name: 'Подтвердить состав и рассчитать v3' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Вес ингредиента 1, г', { exact: true }), { target: { value: '220' } });
    fireEvent.change(screen.getByLabelText('Общий вес порции, г', { exact: true }), { target: { value: '440' } });
    expect(screen.getByRole('button', { name: 'Подтвердить состав и рассчитать v3' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Применить вес порции' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить состав и рассчитать v3' }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].items[0]).toMatchObject({ grams: 440, ml: 400 });
  });
});
