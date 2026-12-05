import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Flame, Heart, Lock, Loader2, Watch } from "lucide-react";
import OnboardingLayout from "@/components/OnboardingLayout";
import { connectAppleHealth } from "@/lib/appleHealth";
import { useT, type TranslationKey } from "@/i18n";

const perks: { icon: typeof Flame; key: TranslationKey }[] = [
  { icon: Flame, key: "health.burn" },
  { icon: Watch, key: "health.watch" },
  { icon: Lock, key: "health.private" },
];

const StepHealth = () => {
  const navigate = useNavigate();
  const { t } = useT();
  const [connecting, setConnecting] = useState(false);

  const next = () => navigate("/app/onboarding/source");

  const handleConnect = async () => {
    setConnecting(true);
    await connectAppleHealth();
    setConnecting(false);
    next();
  };

  return (
    <OnboardingLayout step={6} totalSteps={9}>
      <div className="flex flex-col items-center text-center mb-8">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 18 }}
          className="w-20 h-20 rounded-3xl bg-card border border-primary/40 flex items-center justify-center mb-6"
          style={{ boxShadow: "0 0 32px hsl(var(--primary) / 0.35)" }}
        >
          <Heart className="w-10 h-10 text-primary" fill="currentColor" />
        </motion.div>
        <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">{t("health.title")}</h2>
        <p className="text-muted-foreground mt-2 text-base">{t("health.subtitle")}</p>
      </div>

      <div className="space-y-2 flex-1">
        {perks.map(({ icon: Icon, key }, i) => (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.06 }}
            className="flex items-center gap-3 p-4 rounded-xl border border-border bg-card"
          >
            <Icon className="w-5 h-5 text-primary shrink-0" />
            <p className="text-sm text-foreground text-left">{t(key)}</p>
          </motion.div>
        ))}
      </div>

      <button
        onClick={() => void handleConnect()}
        disabled={connecting}
        className="gradient-glow text-primary-foreground font-semibold text-base px-8 py-4 rounded-2xl shadow-glow flex items-center gap-2 w-full justify-center mt-6 disabled:opacity-70"
      >
        {connecting ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
        {t("health.connect")} {!connecting && <ArrowRight className="w-5 h-5" />}
      </button>
      <button
        onClick={next}
        disabled={connecting}
        className="w-full mt-2 py-3 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        {t("health.notNow")}
      </button>
    </OnboardingLayout>
  );
};

export default StepHealth;
