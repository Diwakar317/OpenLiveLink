-- Table for daily JCB Data Insights (Operating/Working/Idle Hours + Fuel Used in Liters)
CREATE TABLE IF NOT EXISTS public.machine_daily_insights (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  machine_id character varying NOT NULL,
  date date NOT NULL,
  operating_hours double precision NOT NULL DEFAULT 0,
  working_hours double precision NOT NULL DEFAULT 0,
  idle_hours double precision NOT NULL DEFAULT 0,
  engine_off_hours double precision NOT NULL DEFAULT 0,
  working_perct double precision NOT NULL DEFAULT 0,
  idle_perct double precision NOT NULL DEFAULT 0,
  fuel_used_liters double precision NOT NULL DEFAULT 0,
  avg_fuel_consumption double precision NOT NULL DEFAULT 0,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT machine_daily_insights_pkey PRIMARY KEY (id),
  CONSTRAINT unique_machine_daily_insights UNIQUE (machine_id, date)
);

CREATE INDEX IF NOT EXISTS idx_machine_daily_insights_machine_date
  ON public.machine_daily_insights USING btree (machine_id, date DESC);

ALTER TABLE public.machine_daily_insights ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read access for all users" ON public.machine_daily_insights;
CREATE POLICY "Allow read access for all users"
  ON public.machine_daily_insights
  FOR SELECT
  USING (true);
