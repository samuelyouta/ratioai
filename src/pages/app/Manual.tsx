import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Plus, Minus } from "lucide-react";
import { createMealId, saveMeal, type Meal, type MealItem } from "@/lib/profile";
import { maybeRequestReview } from "@/lib/reviewPrompt";
import { trackEvent } from "@/lib/mixpanel";
import { formatDayLabel, isToday, timestampForDay } from "@/lib/dayKey";
import { readDayParam, withDay } from "@/lib/loggingDay";
import { toast } from "@/hooks/use-toast";
import PortionGuideList from "@/components/app/PortionGuideList";
import { FOODS, type FoodDef } from "@/lib/foodDb";
import { useT } from "@/i18n";

type Selected = { food: FoodDef; servings: number };

const Manual = () => {
  const navigate = useNavigate();
  const { t } = useT();
  const [searchParams] = useSearchParams();
  const targetDay = readDayParam(searchParams);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Selected[]>([]);
  const [title, setTitle] = useState("");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FOODS.slice(0, 10);
    return FOODS.filter((f) => f.name.toLowerCase().includes(q));
  }, [query]);

  const totals = useMemo(() => {
    return selected.reduce(
      (acc, s) => ({
        cal: acc.cal + s.food.cal * s.servings,
        p: acc.p + s.food.p * s.servings,
        c: acc.c + s.food.c * s.servings,
        f: acc.f + s.food.f * s.servings,
      }),
      { cal: 0, p: 0, c: 0, f: 0 },
    );
  }, [selected]);

  const addFood = (food: FoodDef) => {
    setSelected((prev) => {
      const idx = prev.findIndex((s) => s.food.name === food.name);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], servings: copy[idx].servings + 1 };
        return copy;
      }
      return [...prev, { food, servings: 1 }];
    });
  };

  const adjust = (name: string, delta: number) => {
    setSelected((prev) =>
      prev
        .map((s) => (s.food.name === name ? { ...s, servings: Math.max(0, +(s.servings + delta).toFixed(2)) } : s))
        .filter((s) => s.servings > 0),
    );
  };

  const handleSave = () => {
    if (selected.length === 0) {
      toast({ title: t("man.addOne"), description: t("man.addOneDesc") });
      return;
    }
    const items: MealItem[] = selected.map((s) => ({
      name: s.food.name,
      portion: s.servings === 1 ? s.food.unit : `${s.servings} × ${s.food.unit}`,
      basePortion: s.food.unit,
      servings: s.servings,
      baseMacros: {
        calories: s.food.cal,
        protein: s.food.p,
        carbs: s.food.c,
        fat: s.food.f,
      },
      calories: Math.round(s.food.cal * s.servings),
      protein: +(s.food.p * s.servings).toFixed(1),
      carbs: +(s.food.c * s.servings).toFixed(1),
      fat: +(s.food.f * s.servings).toFixed(1),
    }));
    const meal: Meal = {
      id: createMealId(),
      loggedAt: timestampForDay(targetDay),
      title: title.trim() || (items.length === 1 ? items[0].name : t("man.entry")),
      icon: "",
      items,
      totalCalories: items.reduce((s, i) => s + i.calories, 0),
      totalProtein: +items.reduce((s, i) => s + i.protein, 0).toFixed(1),
      totalCarbs: +items.reduce((s, i) => s + i.carbs, 0).toFixed(1),
      totalFat: +items.reduce((s, i) => s + i.fat, 0).toFixed(1),
      hiddenIngredient: null,
      source: "manual",
      verified: true,
    };
    const outcome = saveMeal(meal);
    if (outcome.ok) trackEvent("Meal Logged", { source: "manual" });
    if (!outcome.ok) {
      toast({
        title: t("man.saveFail"),
        description: t("man.storage"),
      });
      return;
    }
    maybeRequestReview(meal.source);
    toast({
      title: t("man.logged"),
      description: t("man.loggedDesc", { cal: meal.totalCalories, where: formatDayLabel(targetDay) }),
    });
    navigate(withDay("/app/today", targetDay));
  };

  return (
    <div className="min-h-screen bg-background pb-40">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-background/90 backdrop-blur border-b border-border safe-top-sticky">
        <div className="px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center"
            aria-label={t("common.back")}
          >
            <ArrowLeft className="w-4 h-4 text-foreground" />
          </button>
          <div className="flex-1">
            <h1 className="text-base font-semibold text-foreground leading-tight">{t("man.title")}</h1>
            <p className="text-[11px] text-muted-foreground">
              {isToday(targetDay)
                ? t("man.noAI")
                : t("desc.adding", { day: formatDayLabel(targetDay) })}
            </p>
          </div>
        </div>

        <div className="px-4 pb-3">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("man.search")}
            className="w-full h-11 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground text-sm border border-border focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
      </div>

      {/* Selected items */}
      {selected.length > 0 && (
        <div className="px-4 pt-4">
          <h2 className="text-xs font-semibold text-foreground uppercase tracking-wide mb-2">
            {t("man.yourMeal")}
          </h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("man.mealName")}
            className="w-full h-10 px-3 mb-3 rounded-lg bg-secondary/60 text-sm text-foreground placeholder:text-muted-foreground border border-border focus:outline-none"
          />
          <div className="space-y-2">
            {selected.map((s) => (
              <div
                key={s.food.name}
                className="flex items-center gap-3 bg-card border border-border rounded-xl p-3"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{s.food.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {t("man.selected", { cal: Math.round(s.food.cal * s.servings), servings: s.servings, unit: s.food.unit })}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjust(s.food.name, -0.5)}
                    className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center"
                    aria-label={t("man.dec")}
                  >
                    <Minus className="w-3.5 h-3.5 text-foreground" />
                  </button>
                  <span className="w-8 text-center text-sm font-medium text-foreground">{s.servings}</span>
                  <button
                    onClick={() => adjust(s.food.name, 0.5)}
                    className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center"
                    aria-label={t("man.inc")}
                  >
                    <Plus className="w-3.5 h-3.5 text-foreground" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <PortionGuideList
            items={selected.map((s) => ({
              name: s.food.name,
              portion: `${Math.round(s.food.unitGrams * s.servings)}g`,
            }))}
            title={t("desc.guide")}
            compact
          />
        </div>
      )}

      {/* Results */}
      <div className="px-4 pt-5">
        <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
          {query ? t("man.results", { n: results.length }) : t("man.common")}
        </h2>
        {results.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-muted-foreground mb-3">{t("man.noMatches", { query })}</p>
            <button
              onClick={() => navigate(`/app/describe?q=${encodeURIComponent(query)}`)}
              className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-primary/15 border border-primary/30 text-sm font-medium text-foreground"
            >
              {t("man.describeInstead")}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {results.map((f) => (
              <button
                key={f.name}
                onClick={() => addFood(f)}
                className="w-full flex items-center gap-3 bg-card hover:bg-card/80 border border-border rounded-xl p-3 text-left transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{f.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {t("man.perUnit", { cal: f.cal, p: f.p, c: f.c, f: f.f, unit: f.unit })}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
                  <Plus className="w-4 h-4 text-primary" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sticky save bar */}
      {selected.length > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="fixed bottom-0 left-0 right-0 z-30 bg-background/95 backdrop-blur border-t border-border px-4 py-3 safe-bottom"
        >
          <div className="flex items-center justify-between mb-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("man.total")}</p>
              <p className="text-lg font-bold text-foreground">{Math.round(totals.cal)} {t("common.cal")}</p>
            </div>
            <div className="flex gap-3 text-[11px] text-muted-foreground">
              <span>{t("desc.p")} {totals.p.toFixed(0)}g</span>
              <span>{t("desc.c")} {totals.c.toFixed(0)}g</span>
              <span>{t("desc.f")} {totals.f.toFixed(0)}g</span>
            </div>
          </div>
          <button
            onClick={handleSave}
            className="w-full h-12 rounded-xl gradient-glow shadow-glow text-sm font-semibold text-primary-foreground"
          >
            {selected.length === 1 ? t("man.logItem1") : t("man.logItems", { n: selected.length })}
          </button>
        </motion.div>
      )}
    </div>
  );
};

export default Manual;
