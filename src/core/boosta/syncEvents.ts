import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { BoostaEvent } from '@/core/store/slices/boostaSlice';
import { dualInsert, dualUpsert } from './dualWrite';

// Compatibility typing for optional legacy tables not in generated Cloud types.
// This is the existing client, not a second connection; query errors still return [].
type LegacyRow = { id: string; user_id: string; category: string; name: string; timestamp: string };
type LegacyTable<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type LegacyDatabase = { public: {
  Tables: {
    boosta_events: LegacyTable<LegacyRow>;
    boosta_daily_summary: LegacyTable<DailySummary & { user_id: string }>;
  };
  Views: Record<never, never>;
  Functions: Record<never, never>;
} };
export const legacyReadClient = supabase as unknown as SupabaseClient<LegacyDatabase>;

export async function persistEvent(event: BoostaEvent): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await dualInsert('boosta_events', {
      id: event.id,
      user_id: user.id,
      category: event.category,
      name: event.name,
      timestamp: new Date(event.timestamp).toISOString(),
      impact_real: event.impactReal,
      impact_ghost: event.impactGhost,
      verdict: event.verdict,
      note: event.note ?? null,
    });
  } catch {
    // silent — local store is source of truth during session
  }
}

export async function closeDailySummary(
  date: string,
  course: string,
  endReal: number,
  endGhost: number,
  eventsCount: number,
): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await dualUpsert('boosta_daily_summary', {
      user_id: user.id,
      date,
      course,
      end_real: endReal,
      end_ghost: endGhost,
      events_count: eventsCount,
    }, 'user_id,date');
  } catch {
    // silent
  }
}

export interface DailySummary {
  date: string;
  course: string;
  end_real: number;
  end_ghost: number;
  events_count: number;
}

export async function fetchLast30Days(): Promise<DailySummary[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await legacyReadClient
      .from('boosta_daily_summary')
      .select('date, course, end_real, end_ghost, events_count')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
      .limit(30);

    if (error) return [];
    return data ?? [];
  } catch {
    return [];
  }
}
