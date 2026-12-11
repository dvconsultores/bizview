-- Ventas por marca (tipo: marcas). Proforma + Devolución; sin descuentos ni ajustes.
-- Una fila por línea de documento; las devoluciones restan.
-- Incluye el detalle de la línea (cantidad, costo, precio, total_producto) y los totales del
-- documento (exento, imponible, subtotal, iva, total).
-- iva y total se leen del documento aplicando la retención de IVA:
--   iva_neto   = iva_cobrado si eximido, si no iva.
--   total_neto = total - (iva - iva_neto).
-- Los totales del documento se repiten en cada línea del mismo documento: para totalizar a
-- nivel de documento hay que agrupar por comprobante_id. Para sumar por marca, producto,
-- cliente o vendedor se usa total_producto (monto de la línea, sin IVA).
-- Alcance: documentos desde el 1 de enero de 2025 (2025 y 2026 completos, para comparar contra
-- el año anterior). Cada corrida recarga la ventana :window_start / :window_end; la recarga
-- completa trae todo el alcance.
WITH ventas AS (
  SELECT
    'venta'::text                                               AS tipo,
    dp.id                                                       AS detalle_id,
    p.id                                                        AS comprobante_id,
    (p.fecha_proforma AT TIME ZONE 'America/Caracas')::date     AS fecha,
    p.empresa_id, p.cliente_id, p.vendedor_id, dp.producto_id,
    dp.cantidad::numeric                                        AS cantidad,
    dp.costo,
    dp.costo * dp.cantidad                                      AS costo_total,
    dp.precio_seleccionado                                      AS precio,
    dp.total_producto,
    p.exento,
    p.imponible,
    p.subtotal,
    CASE WHEN p.eximido THEN p.iva_cobrado ELSE p.iva END       AS iva,
    p.total - (p.iva - CASE WHEN p.eximido THEN p.iva_cobrado ELSE p.iva END) AS total
  FROM public.backend_detalleproforma dp
  JOIN public.backend_proforma p ON p.id = dp.proforma_id
  WHERE p.anulado = false
    AND p.pedido_id IS NOT NULL
    AND (p.fecha_proforma AT TIME ZONE 'America/Caracas')::date >= DATE '2025-01-01'
    AND (p.fecha_proforma AT TIME ZONE 'America/Caracas')::date >= :window_start
    AND (p.fecha_proforma AT TIME ZONE 'America/Caracas')::date <  :window_end
),
devoluciones AS (
  SELECT
    'devolucion'::text                                          AS tipo,
    dd.id                                                       AS detalle_id,
    nd.id                                                       AS comprobante_id,
    (nd.fecha_creacion AT TIME ZONE 'America/Caracas')::date    AS fecha,
    nd.empresa_id, nd.cliente_id, nd.vendedor_id, dd.producto_id,
    -dd.cantidad_devolver::numeric                              AS cantidad,
    dd.costo,
    dd.costo * dd.cantidad_devolver * -1                        AS costo_total,
    dd.precio_seleccionado                                      AS precio,
    dd.total_producto_devolver * -1                             AS total_producto,
    -nd.exento_devuelto                                         AS exento,
    -nd.imponible_devuelto                                      AS imponible,
    -nd.subtotal_devuelto                                       AS subtotal,
    -CASE WHEN nd.eximido THEN nd.iva_cobrado ELSE nd.iva_devuelto END AS iva,
    -(nd.total_devuelto - (nd.iva_devuelto - CASE WHEN nd.eximido THEN nd.iva_cobrado ELSE nd.iva_devuelto END)) AS total
  FROM public.backend_detallenotadevolucion dd
  JOIN public.backend_notadevolucion nd ON nd.id = dd.nota_devolucion_id
  WHERE nd.anulado = false
    AND nd.proforma_id IS NOT NULL
    AND (nd.fecha_creacion AT TIME ZONE 'America/Caracas')::date >= DATE '2025-01-01'
    AND (nd.fecha_creacion AT TIME ZONE 'America/Caracas')::date >= :window_start
    AND (nd.fecha_creacion AT TIME ZONE 'America/Caracas')::date <  :window_end
),
lineas AS (
  SELECT * FROM ventas
  UNION ALL SELECT * FROM devoluciones
)
SELECT
  l.tipo,
  l.detalle_id,
  l.comprobante_id,
  l.fecha,
  COALESCE(e.nombre, 'Sin empresa')::text      AS empresa,
  COALESCE(m.nombre, 'Sin marca')::text        AS marca,
  COALESCE(pr.nombre, 'Sin producto')::text    AS producto,
  COALESCE(c.nombre, 'Sin cliente')::text      AS cliente,
  COALESCE(v.nombre, 'Sin vendedor')::text     AS vendedor,
  l.cantidad,
  l.costo,
  l.costo_total,
  l.precio,
  l.total_producto,
  l.exento,
  l.imponible,
  l.subtotal,
  l.iva,
  l.total
FROM lineas l
LEFT JOIN public.backend_empresa   e  ON e.id  = l.empresa_id
LEFT JOIN public.backend_producto pr ON pr.id = l.producto_id
LEFT JOIN public.backend_marca     m  ON m.id  = pr.marca_id
LEFT JOIN public.backend_cliente   c  ON c.id  = l.cliente_id
LEFT JOIN public.backend_vendedor  v  ON v.id  = l.vendedor_id
