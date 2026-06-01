import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { COURSE_LIST } from '@/core/course';
import type { CourseKey, CourseStrictness } from '@/core/course';
import { useAppStore } from '@/core/store/appStore';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STRICTNESS_OPTIONS: { key: CourseStrictness; label: string; hint: string }[] = [
  { key: 'soft', label: 'Мягкая', hint: 'Маленькие шаги, без давления.' },
  { key: 'balanced', label: 'Средняя', hint: 'Обычный темп, баланс.' },
  { key: 'focused', label: 'Продвинутая', hint: 'Строже к отклонениям.' },
];

export default function CourseSwitcherDrawer({ open, onOpenChange }: Props) {
  const navigate = useNavigate();
  const course = useAppStore((s) => s.course);
  const setCourse = useAppStore((s) => s.setCourse);
  const clearIntensivePlan = useAppStore((s) => s.clearIntensivePlan);
  const setPlanOptions = useAppStore((s) => s.setIntensivePlanOptions);

  const [pickedCourse, setPickedCourse] = useState<CourseKey>(course.activeCourse);
  const [pickedStrictness, setPickedStrictness] = useState<CourseStrictness>(course.strictness);

  const apply = () => {
    const courseChanged = pickedCourse !== course.activeCourse;
    setCourse({
      activeCourse: pickedCourse,
      strictness: pickedStrictness,
      startedAt: courseChanged ? new Date().toISOString() : course.startedAt,
    });
    // если сменили главный курс — сбрасываем старый план и идём в PlanForge за новой программой
    if (courseChanged) {
      clearIntensivePlan();
      setPlanOptions([]);
    }
    onOpenChange(false);
    navigate('/boosta/plan-forge');
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className="flex flex-col"
        style={{ maxHeight: '92dvh', height: '92dvh' }}
      >
        <DrawerHeader className="shrink-0">
          <DrawerTitle>Выбор курса и программы</DrawerTitle>
        </DrawerHeader>

        <div
          className="flex-1 overflow-y-auto overscroll-contain px-4 pb-2 space-y-5"
          style={{ WebkitOverflowScrolling: 'touch' as never }}
        >
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-bold mb-2">
              Главный курс
            </p>
            <div className="space-y-2">
              {COURSE_LIST.map((c) => {
                const active = pickedCourse === c.key;
                return (
                  <button
                    key={c.key}
                    onClick={() => setPickedCourse(c.key)}
                    className={`w-full text-left p-3 rounded-2xl border transition-colors ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-border/40 bg-card/50'
                    }`}
                  >
                    <p className="text-sm font-display font-bold">{c.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {c.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-bold mb-2">
              Программа на 14 дней
            </p>
            <div className="grid grid-cols-3 gap-2">
              {STRICTNESS_OPTIONS.map((opt) => {
                const active = pickedStrictness === opt.key;
                return (
                  <button
                    key={opt.key}
                    onClick={() => setPickedStrictness(opt.key)}
                    className={`p-3 rounded-xl border text-left min-h-[72px] ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-border/40 bg-card/40'
                    }`}
                  >
                    <p className="text-[12px] font-bold">{opt.label}</p>
                    <p className="text-[10px] text-muted-foreground leading-snug mt-1">
                      {opt.hint}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-muted-foreground mt-2 leading-snug">
              После выбора ИИ соберёт три варианта программы под твой профиль.
            </p>
          </div>
        </div>

        <div
          className="shrink-0 border-t border-border/40 bg-background px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] space-y-2"
        >
          <button
            onClick={apply}
            className="w-full py-3.5 rounded-2xl bg-primary text-primary-foreground font-bold text-sm"
          >
            Применить и собрать программу
          </button>
          <p className="text-[10px] text-muted-foreground text-center">
            Навигационная оценка направления, а не медицинская гарантия.
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
