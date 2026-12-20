import { describe, expect, it } from 'vitest';
import { buildDailyTimeline } from '@/core/domain/state/buildDailyTimeline';
import { newEvent } from '@/core/store/types/events';

describe('daily timeline event compatibility', () => {
  it('keeps tokens in the day timeline with their existing course impact', () => {
    const token = newEvent({ type: 'token.logged', source: 'home', payload: {
      tokenId: 'walk', labelRu: 'Прогулка', signals: { isEvening: false, isLate: false },
    } });
    const entries = buildDailyTimeline([token], 'energy');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: token.id, kind: 'token', title: 'Прогулка', scoreDelta: 7 });
  });
  it('uses the scan product name and recorded impact instead of missing fields', () => {
    const scan = newEvent({ type: 'scan.completed', source: 'scanner', payload: {
      verdict: 'green', productName: 'Яблоко', impactHints: { readiness: 4 },
    } });
    expect(buildDailyTimeline([scan])[0]).toMatchObject({ title: 'Яблоко', scoreDelta: 4 });
  });
  it('keeps recovery records visible in the day timeline', () => {
    const recovery = newEvent({ type: 'recovery.recorded', source: 'day', payload: {} });
    expect(buildDailyTimeline([recovery])[0]).toMatchObject({ id: recovery.id, kind: 'recovery' });
  });
});
