-- Guarda la regla, no cambia precios existentes ni los permisos de productos.
-- Campos de la regla: pct, referencia y redondeo opcional.
-- Los precios finales siguen en precios / precio_clientes / precio_patagonia.
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS ajustes_precio_lista jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(ajustes_precio_lista) = 'object');

COMMENT ON COLUMN public.productos.ajustes_precio_lista IS
  'Reglas por ID de lista: {pct, referencia}. El precio materializado sigue en precios.';

NOTIFY pgrst, 'reload schema';
