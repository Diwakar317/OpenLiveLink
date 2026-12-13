-- GSTR-2A B2B synced periods, suppliers, and invoices
-- Run this SQL once in your Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.gst_gstr2a_periods (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  taxpayer_gstin text NOT NULL,
  fy text NOT NULL,
  rtn_prd text NOT NULL,
  month_label text NOT NULL,
  supplier_count integer NOT NULL DEFAULT 0,
  invoice_count integer NOT NULL DEFAULT 0,
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gst_gstr2a_periods_pkey PRIMARY KEY (id),
  CONSTRAINT unique_gst_gstr2a_period UNIQUE (taxpayer_gstin, rtn_prd)
);

CREATE INDEX IF NOT EXISTS idx_gst_gstr2a_periods_fy_prd
  ON public.gst_gstr2a_periods (fy, rtn_prd);

CREATE TABLE IF NOT EXISTS public.gst_gstr2a_suppliers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  taxpayer_gstin text NOT NULL,
  fy text NOT NULL,
  rtn_prd text NOT NULL,
  ctin text NOT NULL,
  cname text NOT NULL DEFAULT '',
  invoice_count integer NOT NULL DEFAULT 0,
  cfs text,
  filing_date_gstr1 text,
  filing_period_gstr1 text,
  gstr3b_status text,
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gst_gstr2a_suppliers_pkey PRIMARY KEY (id),
  CONSTRAINT unique_gst_gstr2a_supplier UNIQUE (taxpayer_gstin, rtn_prd, ctin)
);

CREATE INDEX IF NOT EXISTS idx_gst_gstr2a_suppliers_prd_ctin
  ON public.gst_gstr2a_suppliers (rtn_prd, ctin);

CREATE TABLE IF NOT EXISTS public.gst_gstr2a_invoices (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  taxpayer_gstin text NOT NULL,
  fy text NOT NULL,
  rtn_prd text NOT NULL,
  ctin text NOT NULL,
  inum text NOT NULL,
  idt text,
  inv_typ text NOT NULL DEFAULT 'R',
  pos text,
  rchrg text,
  val numeric(14, 2) NOT NULL DEFAULT 0,
  txval numeric(14, 2) NOT NULL DEFAULT 0,
  iamt numeric(14, 2) NOT NULL DEFAULT 0,
  camt numeric(14, 2) NOT NULL DEFAULT 0,
  samt numeric(14, 2) NOT NULL DEFAULT 0,
  csamt numeric(14, 2) NOT NULL DEFAULT 0,
  chksum text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gst_gstr2a_invoices_pkey PRIMARY KEY (id),
  CONSTRAINT unique_gst_gstr2a_invoice UNIQUE (taxpayer_gstin, rtn_prd, ctin, inum, inv_typ)
);

CREATE INDEX IF NOT EXISTS idx_gst_gstr2a_invoices_prd_ctin
  ON public.gst_gstr2a_invoices (rtn_prd, ctin);

ALTER TABLE public.gst_gstr2a_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_gstr2a_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_gstr2a_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated access to gst_gstr2a_periods" ON public.gst_gstr2a_periods;
CREATE POLICY "Authenticated access to gst_gstr2a_periods"
  ON public.gst_gstr2a_periods
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to gst_gstr2a_suppliers" ON public.gst_gstr2a_suppliers;
CREATE POLICY "Authenticated access to gst_gstr2a_suppliers"
  ON public.gst_gstr2a_suppliers
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated access to gst_gstr2a_invoices" ON public.gst_gstr2a_invoices;
CREATE POLICY "Authenticated access to gst_gstr2a_invoices"
  ON public.gst_gstr2a_invoices
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.gst_profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  gstin text NOT NULL,
  gst_username text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gst_profiles_pkey PRIMARY KEY (id),
  CONSTRAINT unique_gst_profile_gstin UNIQUE (gstin)
);

ALTER TABLE public.gst_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated access to gst_profiles" ON public.gst_profiles;
CREATE POLICY "Authenticated access to gst_profiles"
  ON public.gst_profiles
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
