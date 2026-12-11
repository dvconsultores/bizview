# Plan: 001-ventas-medicalvet

**Spec**: [spec.md](./spec.md)

## Artefactos

- `integrations/ventas-medicalvet/integration.yaml`: dataset `ventas`, clave `tipo, detalle_id`, fecha `fecha`, ventana de 45 días y reconstrucción completa semanal.
- `integrations/ventas-medicalvet/queries/ventas.sql`: proformas con pedido y devoluciones ligadas a proforma, unidas con `UNION ALL` y cruzadas con empresa, producto → marca, cliente y vendedor; alcance desde 2025-01-01.

## Decisiones

- Carga incremental (antes recarga completa): dos años de líneas no se recargan en cada corrida.
- El contrato del dataset cambia (`monto` → `total_producto` y columnas nuevas): la primera corrida tras aplicar es una recarga completa.

## Verificación

- `bizview validate --write-lock` sin errores.
