import type { DomainEvent } from '../../store/types/events';
import type { CourseKey } from '../../course/types';
import { computeTokenDelta } from '../../store/calculators/computeTokenDelta';
import { filterToday } from '../../store/calculators/_helpers';

export interface TimelineEntry {
  id: string;
  time: string;         // HH:MM
  iso: string;
  kind: 'scan' | 'meal' | 'hydration' | 'supplement' | 'habit' | 'sleep' | 'insight' | 'token' | 'recovery';
  scoreDelta?: number;
  title: string;
  subtitle?: string;
  verdict?: 'green' | 'yellow' | 'red';
  meta?: Record<string, unknown>;
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function buildDailyTimeline(events: DomainEvent[], activeCourse: CourseKey | null = null): TimelineEntry[] {
  const today = filterToday(events);
  const out: TimelineEntry[] = today.map(e => {
    switch (e.type) {
      case 'token.logged':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'token',
          title: e.payload.labelRu, scoreDelta: computeTokenDelta({
            tokenId: e.payload.tokenId, isEvening: Boolean(e.payload.signals?.isEvening),
            isLate: Boolean(e.payload.signals?.isLate), activeCourse,
          }) };
      case 'recovery.recorded':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'recovery', title: 'Восстановление' };
      case 'scan.completed':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'scan',
          title: e.payload.title ?? e.payload.productName ?? 'Скан', subtitle: e.payload.recommendation, verdict: e.payload.verdict, scoreDelta: e.payload.impactHints?.readiness };
      case 'meal.logged':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'meal',
          title: e.payload.title,
          subtitle: e.payload.kcal ? `${e.payload.kcal} ккал · ${e.payload.protein ?? 0}г белка` : undefined,
          verdict: e.payload.verdict };
      case 'hydration.logged':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'hydration',
          title: `${e.payload.ml} мл ${e.payload.beverage ?? 'воды'}` };
      case 'supplement.taken':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'supplement', title: e.payload.name };
      case 'habit.completed':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'habit', title: e.payload.name };
      case 'sleep.recorded':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'sleep',
          title: `Сон ${e.payload.durationHours ?? e.payload.hours ?? 0}ч` };
      case 'insight.generated':
        return { id: e.id, iso: e.createdAt, time: fmt(e.createdAt), kind: 'insight',
          title: e.payload.insight.title, subtitle: e.payload.insight.body };
      default:
        return null;
    }
  }).filter(Boolean) as TimelineEntry[];

  return out.sort((a, b) => a.iso.localeCompare(b.iso));
}
