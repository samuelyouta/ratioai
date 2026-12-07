-- Idempotent: guarantees every piece the app needs to back up meals exists,
-- even on databases where earlier meal migrations were skipped.

CREATE TABLE IF NOT EXISTS public.meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  logged_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.meals
  ADD COLUMN IF NOT EXISTS client_id text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS icon text,
  ADD COLUMN IF NOT EXISTS calories integer,
  ADD COLUMN IF NOT EXISTS protein numeric,
  ADD COLUMN IF NOT EXISTS carbs numeric,
  ADD COLUMN IF NOT EXISTS fat numeric,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS data jsonb;

CREATE INDEX IF NOT EXISTS meals_user_id_logged_at_idx ON public.meals(user_id, logged_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'meals_user_client_id_unique'
  ) THEN
    -- The unique key can't be added while duplicates exist; keep the newest copy.
    DELETE FROM public.meals m
    USING public.meals newer
    WHERE m.user_id = newer.user_id
      AND m.client_id = newer.client_id
      AND (m.updated_at, m.id) < (newer.updated_at, newer.id);

    ALTER TABLE public.meals
      ADD CONSTRAINT meals_user_client_id_unique UNIQUE (user_id, client_id);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.meals TO authenticated;
GRANT ALL ON public.meals TO service_role;
ALTER TABLE public.meals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can view their own meals' AND tablename = 'meals') THEN
    CREATE POLICY "Users can view their own meals" ON public.meals FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can insert their own meals' AND tablename = 'meals') THEN
    CREATE POLICY "Users can insert their own meals" ON public.meals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can update their own meals' AND tablename = 'meals') THEN
    CREATE POLICY "Users can update their own meals" ON public.meals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can delete their own meals' AND tablename = 'meals') THEN
    CREATE POLICY "Users can delete their own meals" ON public.meals FOR DELETE TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;
