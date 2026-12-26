-- SQL Schema for Habitech Constructor
-- Copy and paste this script inside the Supabase SQL Editor to initialize your database tables.

-- 1. Create Projects Table
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT,
  client_email TEXT,
  location JSONB NOT NULL DEFAULT '{"lat": 6.2518, "lng": -75.5636, "address": "Medellín, Colombia"}'::jsonb,
  status TEXT NOT NULL DEFAULT 'planning',
  total_cost NUMERIC NOT NULL DEFAULT 0,
  start_date DATE,
  end_date DATE,
  progress INTEGER NOT NULL DEFAULT 0,
  budget_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  payment_plan JSONB NOT NULL DEFAULT '[]'::jsonb,
  manager_name TEXT,
  manager_phone TEXT,
  client_document_id TEXT,
  phases JSONB NOT NULL DEFAULT '[]'::jsonb,
  contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Si la tabla 'projects' ya existía de una versión anterior, asegúrate de correr estas líneas
-- para agregar las nuevas columnas necesarias sin borrar tu información:
ALTER TABLE projects ADD COLUMN IF NOT EXISTS manager_name TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS manager_phone TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS client_document_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS phases JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS contacts JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS notes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Create Ledger Transactions Table
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  project_name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'income' | 'expense'
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  date DATE NOT NULL,
  receipt_base64 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Si la tabla 'transactions' ya existía, asegúrate de correr estas líneas:
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS personnel_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS personnel_name TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS chequera TEXT;

-- 3. Create Documents Table (contracts, receipt scans)
CREATE TABLE IF NOT EXISTS documents (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  file_base64 TEXT NOT NULL,
  upload_date DATE NOT NULL DEFAULT CURRENT_DATE
);

-- 4. Create Gallery Table (timeline photos and videos)
CREATE TABLE IF NOT EXISTS gallery (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  file_base64 TEXT NOT NULL,
  file_type TEXT NOT NULL, -- 'image' | 'video'
  upload_date DATE NOT NULL DEFAULT CURRENT_DATE
);

-- 5. Create Users Table (email, 4-digit pin, role permission)
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  pin TEXT NOT NULL, -- 4 digit number pin
  role TEXT NOT NULL DEFAULT 'viewer', -- 'admin' | 'editor' | 'viewer'
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS (Row Level Security) and configure permissive policies
-- This allows the frontend to insert, select, update, and delete data out-of-the-box.

-- Projects Policies
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT projects" ON projects;
DROP POLICY IF EXISTS "Public INSERT projects" ON projects;
DROP POLICY IF EXISTS "Public UPDATE projects" ON projects;
DROP POLICY IF EXISTS "Public DELETE projects" ON projects;
CREATE POLICY "Public SELECT projects" ON projects FOR SELECT USING (true);
CREATE POLICY "Public INSERT projects" ON projects FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE projects" ON projects FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE projects" ON projects FOR DELETE USING (true);

-- Transactions Policies
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT transactions" ON transactions;
DROP POLICY IF EXISTS "Public INSERT transactions" ON transactions;
DROP POLICY IF EXISTS "Public UPDATE transactions" ON transactions;
DROP POLICY IF EXISTS "Public DELETE transactions" ON transactions;
CREATE POLICY "Public SELECT transactions" ON transactions FOR SELECT USING (true);
CREATE POLICY "Public INSERT transactions" ON transactions FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE transactions" ON transactions FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE transactions" ON transactions FOR DELETE USING (true);

-- Documents Policies
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT documents" ON documents;
DROP POLICY IF EXISTS "Public INSERT documents" ON documents;
DROP POLICY IF EXISTS "Public UPDATE documents" ON documents;
DROP POLICY IF EXISTS "Public DELETE documents" ON documents;
CREATE POLICY "Public SELECT documents" ON documents FOR SELECT USING (true);
CREATE POLICY "Public INSERT documents" ON documents FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE documents" ON documents FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE documents" ON documents FOR DELETE USING (true);

-- Gallery Policies
ALTER TABLE gallery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT gallery" ON gallery;
DROP POLICY IF EXISTS "Public INSERT gallery" ON gallery;
DROP POLICY IF EXISTS "Public UPDATE gallery" ON gallery;
DROP POLICY IF EXISTS "Public DELETE gallery" ON gallery;
CREATE POLICY "Public SELECT gallery" ON gallery FOR SELECT USING (true);
CREATE POLICY "Public INSERT gallery" ON gallery FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE gallery" ON gallery FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE gallery" ON gallery FOR DELETE USING (true);

-- Users Policies
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT users" ON users;
DROP POLICY IF EXISTS "Public INSERT users" ON users;
DROP POLICY IF EXISTS "Public UPDATE users" ON users;
DROP POLICY IF EXISTS "Public DELETE users" ON users;
CREATE POLICY "Public SELECT users" ON users FOR SELECT USING (true);
CREATE POLICY "Public INSERT users" ON users FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE users" ON users FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE users" ON users FOR DELETE USING (true);

-- Seed default administrator (PIN: 1234)
INSERT INTO users (email, pin, role, name)
VALUES ('constructorahabitecsas@gmail.com', '1234', 'admin', 'Habitech Admin')
ON CONFLICT (email) DO NOTHING;

-- 6. Create Portfolio Table (projects offered to clients)
CREATE TABLE IF NOT EXISTS portfolio (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  main_image TEXT NOT NULL, -- Base64 representation of the cover image
  blueprint_image TEXT, -- Base64 representation of the technical blueprint
  other_images JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of additional Base64 images
  video_url TEXT, -- YouTube link or Base64 video file
  construction_systems JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of strings (e.g., ["Tradicional", "Modular"])
  built_area NUMERIC NOT NULL DEFAULT 0, -- Built M2
  lot_area NUMERIC, -- Lot M2
  logos JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of Base64 logos of brands/partners
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and configure policies for the portfolio table
ALTER TABLE portfolio ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT portfolio" ON portfolio;
DROP POLICY IF EXISTS "Public INSERT portfolio" ON portfolio;
DROP POLICY IF EXISTS "Public UPDATE portfolio" ON portfolio;
DROP POLICY IF EXISTS "Public DELETE portfolio" ON portfolio;
CREATE POLICY "Public SELECT portfolio" ON portfolio FOR SELECT USING (true);
CREATE POLICY "Public INSERT portfolio" ON portfolio FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE portfolio" ON portfolio FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE portfolio" ON portfolio FOR DELETE USING (true);

-- 7. Create Progress Logs Table (timeline logs with multi-media)
CREATE TABLE IF NOT EXISTS progress_logs (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  upload_date DATE NOT NULL DEFAULT CURRENT_DATE,
  media JSONB NOT NULL DEFAULT '[]'::jsonb, -- Contendrá un array de {file_base64: TEXT, file_type: 'image'|'video'}
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and configure policies
ALTER TABLE progress_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT progress_logs" ON progress_logs;
DROP POLICY IF EXISTS "Public INSERT progress_logs" ON progress_logs;
DROP POLICY IF EXISTS "Public UPDATE progress_logs" ON progress_logs;
DROP POLICY IF EXISTS "Public DELETE progress_logs" ON progress_logs;
CREATE POLICY "Public SELECT progress_logs" ON progress_logs FOR SELECT USING (true);
CREATE POLICY "Public INSERT progress_logs" ON progress_logs FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE progress_logs" ON progress_logs FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE progress_logs" ON progress_logs FOR DELETE USING (true);

-- 8. Create Personnel Table
CREATE TABLE IF NOT EXISTS personnel (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  document_id TEXT NOT NULL,
  phone_1 TEXT,
  phone_2 TEXT,
  document_base_64 TEXT,
  arl_base_64 TEXT,
  job_title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and configure policies for the personnel table
ALTER TABLE personnel ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public SELECT personnel" ON personnel;
DROP POLICY IF EXISTS "Public INSERT personnel" ON personnel;
DROP POLICY IF EXISTS "Public UPDATE personnel" ON personnel;
DROP POLICY IF EXISTS "Public DELETE personnel" ON personnel;
CREATE POLICY "Public SELECT personnel" ON personnel FOR SELECT USING (true);
CREATE POLICY "Public INSERT personnel" ON personnel FOR INSERT WITH CHECK (true);
CREATE POLICY "Public UPDATE personnel" ON personnel FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public DELETE personnel" ON personnel FOR DELETE USING (true);

-- 9. Create Agenda / Citas Table
CREATE TABLE IF NOT EXISTS agenda (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'visita_obra',
  date DATE NOT NULL,
  time TEXT NOT NULL DEFAULT '08:00',
  duration INTEGER NOT NULL DEFAULT 60,
  project_id TEXT,
  project_name TEXT,
  location TEXT,
  contact_name TEXT,
  contact_phone TEXT,
  notes TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'scheduled',
  attendees JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and configure policies for the agenda table
ALTER TABLE agenda ENABLE ROW LEVEL SECURITY;
CREATE POLICY "agenda_public_access" ON agenda FOR ALL USING (true) WITH CHECK (true);

-- 10. Create Contacts Directory Table (Directorio Telefónico y de Proveedores)
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'ferreteria',
  specialty TEXT,
  phone TEXT,
  phone_2 TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  project_id TEXT,
  project_name TEXT,
  contact_person TEXT,
  nit_or_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and configure policies for the contacts table
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "contacts_public_access" ON contacts FOR ALL USING (true) WITH CHECK (true);

-- 11. Create Real Estate Projects Table (Proyectos Inmobiliarios / Parcelaciones / Loteos)
CREATE TABLE IF NOT EXISTS real_estate_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT,
  city TEXT,
  total_area NUMERIC DEFAULT 0,
  acquisition_cost NUMERIC NOT NULL DEFAULT 0,
  description TEXT,
  cover_image TEXT, -- Foto principal o render del proyecto
  master_plan_image TEXT, -- Imagen del plano maestro / mapa interactivo de lotes
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'sold_out' | 'paused'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE real_estate_projects ADD COLUMN IF NOT EXISTS cover_image TEXT;
ALTER TABLE real_estate_projects ADD COLUMN IF NOT EXISTS master_plan_image TEXT;

ALTER TABLE real_estate_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "real_estate_projects_public_access" ON real_estate_projects;
CREATE POLICY "real_estate_projects_public_access" ON real_estate_projects FOR ALL USING (true) WITH CHECK (true);

-- 12. Create Real Estate Units Table (Lotes de un proyecto o Propiedades/Casas independientes)
CREATE TABLE IF NOT EXISTS real_estate_units (
  id TEXT PRIMARY KEY,
  project_id TEXT, -- NULL si es un lote/casa/propiedad independiente
  project_name TEXT,
  unit_type TEXT NOT NULL DEFAULT 'lote', -- 'lote' | 'casa' | 'apartamento' | 'finca' | 'local'
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  area_m2 NUMERIC DEFAULT 0,
  location TEXT,
  cost_price NUMERIC NOT NULL DEFAULT 0, -- Costo base para control de margen de ganancia
  sale_price NUMERIC NOT NULL DEFAULT 0, -- Precio de venta
  commission_percent NUMERIC DEFAULT 0, -- % comisión vendedor
  status TEXT NOT NULL DEFAULT 'available', -- 'available' | 'reserved' | 'credit_active' | 'sold'
  images JSONB NOT NULL DEFAULT '[]'::jsonb, -- Galería de fotos del lote / propiedad
  map_x NUMERIC, -- Coordenada X (%) sobre el plano maestro del proyecto
  map_y NUMERIC, -- Coordenada Y (%) sobre el plano maestro del proyecto
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE real_estate_units ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE real_estate_units ADD COLUMN IF NOT EXISTS map_x NUMERIC;
ALTER TABLE real_estate_units ADD COLUMN IF NOT EXISTS map_y NUMERIC;

ALTER TABLE real_estate_units ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "real_estate_units_public_access" ON real_estate_units;
CREATE POLICY "real_estate_units_public_access" ON real_estate_units FOR ALL USING (true) WITH CHECK (true);

-- 13. Create Real Estate Sales & Credit Installments Table (Ventas de Contado y a Crédito en Cortes)
CREATE TABLE IF NOT EXISTS real_estate_sales (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  project_id TEXT,
  project_name TEXT,
  unit_code TEXT,
  unit_name TEXT,
  unit_type TEXT,
  buyer_name TEXT NOT NULL,
  buyer_document TEXT,
  buyer_phone TEXT,
  buyer_email TEXT,
  seller_name TEXT,
  seller_email TEXT,
  commission_percent NUMERIC DEFAULT 0,
  commission_amount NUMERIC DEFAULT 0,
  cost_price NUMERIC NOT NULL DEFAULT 0,
  sale_price NUMERIC NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'credit', -- 'cash' | 'credit'
  down_payment NUMERIC NOT NULL DEFAULT 0,
  financed_amount NUMERIC NOT NULL DEFAULT 0,
  interest_rate NUMERIC DEFAULT 0,
  interest_type TEXT DEFAULT 'none', -- 'none' | 'monthly' | 'flat'
  total_interest NUMERIC DEFAULT 0,
  total_to_pay NUMERIC NOT NULL DEFAULT 0,
  installments_count INTEGER DEFAULT 1,
  frequency TEXT DEFAULT 'monthly', -- 'monthly' | 'biweekly' | 'custom'
  start_date DATE,
  installments JSONB NOT NULL DEFAULT '[]'::jsonb, -- Cortes con abonos parciales y comprobantes
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'paid' | 'cancelled'
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE real_estate_sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "real_estate_sales_public_access" ON real_estate_sales;
CREATE POLICY "real_estate_sales_public_access" ON real_estate_sales FOR ALL USING (true) WITH CHECK (true);

-- 14. Create Inventory & Construction Surplus Table (Inventario General, Apartados en Proveedores y Sobrantes de Obra)
CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  code TEXT,
  name TEXT NOT NULL,
  origin_type TEXT NOT NULL DEFAULT 'purchase', -- 'purchase' | 'surplus' (sobrante de obra) | 'reservation' (apartado en proveedor/ladrillera)
  category TEXT NOT NULL DEFAULT 'materiales', -- 'materiales' | 'herramientas' | 'equipos' | 'acabados' | 'electricos' | 'seguridad' | 'otros'
  quantity NUMERIC NOT NULL DEFAULT 1, -- Stock disponible actual (o pendiente por retirar en apartado)
  reserved_quantity NUMERIC DEFAULT 0, -- Para apartados: cantidad total apartada inicialmente
  withdrawn_quantity NUMERIC DEFAULT 0, -- Para apartados: cantidad ya retirada del proveedor
  unit TEXT NOT NULL DEFAULT 'unidades',
  unit_price NUMERIC NOT NULL DEFAULT 0, -- Precio unitario de compra / pactado
  total_price NUMERIC NOT NULL DEFAULT 0, -- Valor total pactado / compra
  amount_paid NUMERIC DEFAULT 0, -- Total pagado o abonado al proveedor
  supplier_payments JSONB NOT NULL DEFAULT '[]'::jsonb, -- Historial de abonos al proveedor (ladrillera/ferretería)
  purchase_date DATE, -- Cuándo se compró, apartó o recuperó el sobrante
  supplier_name TEXT, -- A quién se compró o dónde está apartado
  supplier_phone TEXT,
  supplier_address TEXT, -- Dirección del proveedor / ladrillera
  current_location TEXT, -- En dónde está actualmente
  location_address TEXT, -- Dirección física exacta donde se encuentra guardado
  custodian TEXT, -- Persona encargada / responsable actual
  source_project_id TEXT, -- Si es sobrante: ID de la obra de donde sobró
  source_project_name TEXT, -- Si es sobrante: Nombre de la obra de donde sobró
  condition TEXT DEFAULT 'nuevo',
  status TEXT NOT NULL DEFAULT 'available', -- 'available' | 'in_use' | 'depleted' | 'damaged'
  photo_base64 TEXT,
  notes TEXT,
  movements JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS reserved_quantity NUMERIC DEFAULT 0;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS withdrawn_quantity NUMERIC DEFAULT 0;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS amount_paid NUMERIC DEFAULT 0;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS supplier_payments JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'inventory_items' AND policyname = 'inventory_items_public_access'
  ) THEN
    CREATE POLICY "inventory_items_public_access" ON inventory_items FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;





