import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { getRecentUniqueMeals, relogMeal, type Meal } from "@/lib/profile";
import { trackMealLogged } from "@/lib/mixpanel";
import { formatDayLabel, todayKey, type DayKey } from "@/lib/dayKey";
import { toast } from "sonner";
import { useT } from "@/i18n";

interface Props {
  /** Max number of meals to show */
  limit?: number;
  /** "row" = horizontal cards (Today), "chips" = one compact line (Log), "stack" = vertical list */
  variant?: "row" | "chips" | "stack";
  /** Optional title override */
  title?: string;
  /** Day the re-log lands on; defaults to today */
  day?: DayKey;
  /** Where to navigate after a re-log; defaults to no navigation */
  onLogged?: (meal: Meal) => void;
}

const RecentMeals = ({ limit = 6, variant = "row", title, day, onLogged }: Props) => {
  const { t } = useT();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setMeals(getRecentUniqueMeals(limit));
  }, [limit]);

  if (meals.length === 0) return null;

  const targetDay = day ?? todayKey();

  const handleRelog = (m: Meal) => {
    setBusyId(m.id);
    const copy = relogMeal(m, targetDay);
    trackMealLogged(m.source);
    toast.success(t("relog.toast"), {
      description: t("relog.toastDesc", {
        title: copy.title,
        cal: copy.totalCalories,
        where: formatDayLabel(targetDay),
      }),
    });
    setMeals(getRecentUniqueMeals(limit));
    onLogged?.(copy);
    setTimeout(() => setBusyId(null), 400);
  };

  if (variant === "chips") {
    return (
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
          {title ?? t("relog.quick")}
        </h3>
        <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
          {meals.map((m) => (
            <motion.button
              key={m.id}
              whileTap={{ scale: 0.96 }}
              onClick={() => handleRelog(m)}
              disabled={busyId === m.id}
              aria-label={t("relog.aria", { title: m.title })}
              className="shrink-0 max-w-[10.5rem] text-left rounded-xl border border-border bg-card hover:border-primary/40 transition-colors px-3 py-2 disabled:opacity-60"
            >
              <p className="text-xs font-semibold text-foreground truncate">{m.title}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                <span className="font-semibold text-primary">{m.totalCalories}</span> {t("common.cal")} · {t("relog.plusLog")}
              </p>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  const heading = (
    <div className="flex items-center justify-between mb-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title ?? t("relog.again")}
      </h3>
      <span className="text-[10px] text-muted-foreground">
        {t("relog.recent", { n: meals.length })}
      </span>
    </div>
  );

  if (variant === "row") {
    return (
      <div>
        {heading}
        <div className="-mx-6 px-6 flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {meals.map((m) => (
            <motion.button
              key={m.id}
              whileTap={{ scale: 0.96 }}
              onClick={() => handleRelog(m)}
              disabled={busyId === m.id}
              className="shrink-0 w-44 text-left rounded-2xl border border-border bg-card hover:border-primary/40 transition-colors p-3 disabled:opacity-60"
            >
              <p className="text-sm font-semibold text-foreground truncate">{m.title}</p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                {m.items.slice(0, 3).map((i) => i.name).join(" · ") || t("relog.savedMeal")}
              </p>
              <div className="flex items-baseline gap-1 mt-2">
                <span className="text-base font-bold text-primary">{m.totalCalories}</span>
                <span className="text-[10px] text-muted-foreground">{t("common.cal")}</span>
                <span className="ml-auto text-[10px] font-semibold text-primary">
                  {t("relog.plusAgain")}
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      {heading}
      <div className="space-y-2">
        {meals.map((m) => (
          <motion.button
            key={m.id}
            whileTap={{ scale: 0.98 }}
            onClick={() => handleRelog(m)}
            disabled={busyId === m.id}
            className="w-full text-left flex items-center gap-3 rounded-xl border border-border bg-card hover:border-primary/40 transition-colors p-3 disabled:opacity-60"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{m.title}</p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                {m.totalCalories} {t("common.cal")} · P {Math.round(m.totalProtein)}g · C{" "}
                {Math.round(m.totalCarbs)}g · F {Math.round(m.totalFat)}g
              </p>
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-primary bg-primary/10 border border-primary/30 rounded-full px-3 py-1">
              {t("relog.plusAgain")}
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
};

export default RecentMeals;
