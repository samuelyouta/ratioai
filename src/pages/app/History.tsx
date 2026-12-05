import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Minus, Plus, Search, Trash2, Pencil, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import BottomNav from "@/components/BottomNav";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  getMeals,
  deleteMeal,
  formatServings,
  itemServings,
  updateMeal,
  withItemServings,
  type Meal,
  type MealItem,
  type MealSource,
  mealDay,
} from "@/lib/profile";
import { formatDayLabel, formatTimeOfDay } from "@/lib/dayKey";
import { useMealLogVersion } from "@/hooks/useMealLog";
import { withDay } from "@/lib/loggingDay";
import { toast } from "sonner";
import { useT, type TranslationKey } from "@/i18n";

type Filter = "all" | MealSource | "verified";

const History = () => {
  const navigate = useNavigate();
  const { t } = useT();
  const [searchParams] = useSearchParams();
  const [meals, setMeals] = useState<Meal[]>(() =>
    [...getMeals()].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
  );
  const mealLogVersion = useMealLogVersion();
  useEffect(() => {
    setMeals([...getMeals()].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)));
  }, [mealLogVersion]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Meal | null>(null);

  // MealDetails links here with ?edit=<id> to open the sheet directly.
  const editId = searchParams.get("edit");
  useEffect(() => {
    if (!editId) return;
    const target = getMeals().find((m) => m.id === editId);
    if (target) setEditing(target);
  }, [editId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return meals.filter((m) => {
      if (filter === "verified" && !m.verified) return false;
      if (filter !== "all" && filter !== "verified" && (m.source ?? "photo") !== filter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [meals, query, filter]);

  const grouped = useMemo(() => {
    const groups: Record<string, Meal[]> = {};
    for (const m of filtered) {
      (groups[mealDay(m)] ??= []).push(m);
    }
    return Object.entries(groups);
  }, [filtered]);

  const handleDelete = (m: Meal) => {
    deleteMeal(m.id);
    setMeals((prev) => prev.filter((x) => x.id !== m.id));
    toast.success(t("hist.deleted"));
  };

  const handleSaveEdit = () => {
    if (!editing) return;
    const ok = updateMeal(editing.id, {
      title: editing.title,
      items: editing.items,
      verified: true,
      notes: editing.notes,
    });
    if (!ok) {
      toast.error(t("hist.saveFail"), {
        description: t("hist.saveFailDesc"),
      });
      return;
    }
    setMeals(
      [...getMeals()].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
    );
    setEditing(null);
    toast.success(t("hist.updated"));
  };

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: t("hist.all") },
    { id: "photo", label: t("hist.photo") },
    { id: "voice", label: t("hist.voice") },
    { id: "manual", label: t("hist.manual") },
    { id: "verified", label: t("hist.verified") },
  ];

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-6 safe-top pb-3 flex items-center gap-3">
        <button
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center"
          aria-label={t("common.back")}
        >
          <ArrowLeft className="w-5 h-5 text-muted-foreground" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-foreground">{t("hist.title")}</h1>
          <p className="text-xs text-muted-foreground">{meals.length} entries logged</p>
        </div>
      </div>

      <div className="px-6 mb-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("hist.search")}
            className="pl-9 bg-card border-border"
          />
        </div>
      </div>

      <div className="px-6 mb-4 flex gap-2 overflow-x-auto no-scrollbar">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
              filter === f.id
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card text-muted-foreground border-border"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="px-6 space-y-6">
        {grouped.length === 0 && (
          <div className="text-center py-16 text-muted-foreground text-sm">
            {t("hist.noMatch")}
          </div>
        )}

        {grouped.map(([day, items]) => (
          <div key={day}>
            <div className="flex items-baseline justify-between mb-2">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {formatDayLabel(day)}
              </h2>
              <button
                onClick={() => navigate(withDay("/app/today", day))}
                className="text-[11px] font-semibold text-primary"
              >
                {t("hist.openDay")}
              </button>
            </div>
            <div className="space-y-2">
              {items.map((m) => {
                const src = (m.source ?? "photo") as MealSource;
                return (
                  <motion.div
                    key={m.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    onClick={() => navigate(`/app/history/${m.id}`)}
                    className="gradient-card rounded-2xl p-3 border border-border flex gap-3 cursor-pointer hover:border-primary/40 transition-colors"
                  >
                    {m.imageDataUrl && (
                      <div className="w-14 h-14 rounded-xl bg-secondary overflow-hidden flex-shrink-0">
                        <img src={m.imageDataUrl} alt={m.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-foreground truncate">
                            {m.title}
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            {formatTimeOfDay(m.loggedAt)} ·{" "}
                            {m.items.length === 1 ? t("hist.item1") : t("hist.items", { n: m.items.length })}
                          </p>
                        </div>
                        <span className="text-sm font-bold text-primary whitespace-nowrap">
                          {m.totalCalories} <span className="text-[10px] text-muted-foreground">{t("common.cal")}</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full">
                          {t(`hist.${src}`)}
                        </span>
                        {m.verified && (
                          <span className="text-[10px] bg-primary/15 text-primary px-2 py-0.5 rounded-full font-semibold">
                            {t("hist.verified")}
                          </span>
                        )}
                        <div className="ml-auto flex gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditing(m);
                            }}
                            className="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
                            aria-label={t("hist.edit")}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(m);
                            }}
                            className="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-destructive"
                            aria-label={t("hist.delete")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
            onClick={() => setEditing(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-md max-h-[85vh] flex-col overflow-hidden bg-card border border-border rounded-3xl"
            >
              <div className="flex items-center justify-between px-5 pt-5 mb-4">
                <h3 className="text-lg font-bold text-foreground">{t("hist.editMeal")}</h3>
                <button
                  onClick={() => setEditing(null)}
                  className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5">
              <label className="text-xs text-muted-foreground">{t("hist.titleLabel")}</label>
              <Input
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="mt-1 mb-4 bg-background border-border"
              />

              <p className="text-xs text-muted-foreground mb-2">{t("hist.itemsPortions")}</p>
              <div className="space-y-2 mb-4">
                {editing.items.map((it, idx) => {
                  const servings = itemServings(it);
                  const patchItem = (next: MealItem) => {
                    const items = [...editing.items];
                    items[idx] = next;
                    setEditing({ ...editing, items });
                  };
                  return (
                    <div key={idx} className="bg-background border border-border rounded-xl p-3">
                      <Input
                        value={it.name}
                        onChange={(e) => patchItem({ ...it, name: e.target.value })}
                        placeholder={t("hist.name")}
                        className="bg-card border-border mb-2"
                      />

                      <label className="text-[10px] text-muted-foreground uppercase">
                        {t("hist.portion")}
                      </label>
                      <div className="flex items-center gap-2 mt-1 mb-2">
                        <Input
                          value={it.basePortion ?? it.portion}
                          onChange={(e) =>
                            patchItem(
                              withItemServings(
                                { ...it, basePortion: e.target.value },
                                servings,
                              ),
                            )
                          }
                          placeholder="e.g. 150g, 1 cup"
                          className="bg-card border-border h-9 text-sm"
                        />
                        <div className="flex items-center gap-1 bg-secondary rounded-lg px-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => patchItem(withItemServings(it, servings - 0.5))}
                            disabled={servings <= 0.5}
                            aria-label={t("hist.fewer")}
                            className="w-7 h-7 flex items-center justify-center text-muted-foreground disabled:opacity-30"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-semibold text-foreground w-7 text-center">
                            {formatServings(servings)}
                          </span>
                          <button
                            type="button"
                            onClick={() => patchItem(withItemServings(it, servings + 0.5))}
                            aria-label={t("hist.morePortions")}
                            className="w-7 h-7 flex items-center justify-center text-muted-foreground"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {(["calories", "protein", "carbs", "fat"] as const).map((k) => (
                          <div key={k}>
                            <label className="text-[10px] text-muted-foreground uppercase">{t(`macro.${k === "calories" ? "calories" : k}` as TranslationKey)}</label>
                            <Input
                              type="number"
                              value={it[k]}
                              onChange={(e) => {
                                const value = Number(e.target.value) || 0;
                                // Typed macros become the new per-serving truth.
                                patchItem({
                                  ...it,
                                  [k]: value,
                                  baseMacros: {
                                    calories: it.baseMacros?.calories ?? it.calories,
                                    protein: it.baseMacros?.protein ?? it.protein,
                                    carbs: it.baseMacros?.carbs ?? it.carbs,
                                    fat: it.baseMacros?.fat ?? it.fat,
                                    [k]: value / servings,
                                  },
                                });
                              }}
                              className="bg-card border-border h-8 text-sm"
                            />
                          </div>
                        ))}
                      </div>
                      <button
                        onClick={() => {
                          const items = editing.items.filter((_, i) => i !== idx);
                          setEditing({ ...editing, items });
                        }}
                        className="text-[11px] text-destructive mt-2"
                      >
                        {t("hist.remove")}
                      </button>
                    </div>
                  );
                })}
                {editing.items.length === 0 && (
                  <p className="text-xs text-muted-foreground">{t("hist.noItems")}</p>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setEditing({
                    ...editing,
                    items: [
                      ...editing.items,
                      {
                        name: t("hist.newItem"),
                        portion: t("hist.serving"),
                        basePortion: t("hist.serving"),
                        servings: 1,
                        baseMacros: { calories: 0, protein: 0, carbs: 0, fat: 0 },
                        calories: 0,
                        protein: 0,
                        carbs: 0,
                        fat: 0,
                      },
                    ],
                  })
                }
                className="w-full mb-4"
              >
                {t("hist.addItem")}
              </Button>

              </div>
              <div className="shrink-0 px-5 pb-5 pt-3">
                <Button onClick={handleSaveEdit} className="w-full gradient-glow text-primary-foreground font-semibold">
                  {t("hist.save")}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <BottomNav />
    </div>
  );
};

export default History;
