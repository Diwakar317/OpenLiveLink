-- Table for daily JCB Machine Utilization (Engine On/Off timeline + Fuel Level %)
CREATE TABLE IF NOT EXISTS public.machine_utilization (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  machine_id character varying NOT NULL,
  date date NOT NULL,
  engine_timeline jsonb NOT NULL DEFAULT '{}'::jsonb,
  fuel_logs jsonb NOT NULL DEFAULT '[]'::jsonb,
  engine_on_minutes integer NOT NULL DEFAULT 0,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT machine_utilization_pkey PRIMARY KEY (id),
  CONSTRAINT unique_machine_utilization_day UNIQUE (machine_id, date)
);

CREATE INDEX IF NOT EXISTS idx_machine_utilization_machine_date
  ON public.machine_utilization USING btree (machine_id, date DESC);

-- Enable Row Level Security (reads allowed for authenticated dashboard users)
ALTER TABLE public.machine_utilization ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read access for all users" ON public.machine_utilization;
CREATE POLICY "Allow read access for all users"
  ON public.machine_utilization
  FOR SELECT
  USING (true);
