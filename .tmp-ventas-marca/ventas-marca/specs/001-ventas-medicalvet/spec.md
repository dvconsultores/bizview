# Integración «ventas-medicalvet»: líneas de venta del ERP Medicalvet (2025 y 2026)

**Tipo**: integracion

**Status**: Approved

**Created**: 2026-11-05 · **Revisada**: 2026-12-01

**Input**: "Nueva consulta de datos: proforma + devolución, sin descuentos ni ajustes; debe traer 2025 y 2026."

## Purpose *(mandatory)*

Dejar en un solo conjunto cada línea vendida por Medicalvet desde el 1 de enero de 2025, con su
marca, producto, cliente, vendedor y empresa, con las devoluciones restando, para que el reporte
«ventas-marca» compare períodos contra el año anterior sin tocar el ERP.

## Clarifications

- Q: ¿Qué documento es la venta? → A: la proforma no anulada **con pedido** (`pedido_id IS NOT NULL`)
  y sus líneas (`backend_detalleproforma`).
- Q: ¿Qué resta? → A: solo las notas de devolución no anuladas ligadas a una proforma
  (`proforma_id IS NOT NULL`). Las notas de descuento y los ajustes ya no entran.
- Q: ¿Qué monto se suma por marca, producto, cliente y vendedor? → A: `total_producto` (monto de
  la línea, sin IVA). Los totales del documento (`exento`, `imponible`, `subtotal`, `iva`, `total`)
  se repiten en cada línea y solo sirven agrupando por `comprobante_id`.
- Q: ¿IVA y total del documento? → A: netos de retención: `iva = iva_cobrado` si `eximido`, si no
  `iva`; `total = total - (iva - iva_neto)`.
- Q: ¿Fecha de negocio? → A: `fecha_proforma` (ventas) y `fecha_creacion` (devoluciones) en
  America/Caracas, truncadas a día.
- Q: ¿Alcance? → A: desde el 2025-01-01, para tener 2025 y 2026 completos.

---

## Integration *(only for Tipo: integracion)*

**Data source**: Medicalvet (PostgreSQL registrada en la instalación)

**Datos personales**: `vendedor` es el nombre del vendedor (`backend_vendedor.nombre`); se incluye
porque el tablero lo pide. No se cargan teléfonos, correos ni direcciones.

**Schedule**: cada hora por defecto (ajustable en Integraciones → Frecuencia); cada corrida recarga
los últimos 45 días; reconstrucción completa los domingos a las 03:00.

**Time zone for business dates**: America/Caracas

### Datasets

#### ventas

- **What one row is**: una línea de proforma (positiva) o de nota de devolución (negativa)
- **Included / excluded**: no anulados; proformas con pedido; devoluciones con proforma; sin
  descuentos, ajustes, facturas ni cotizaciones; fecha desde el 2025-01-01
- **Primary key**: `tipo, detalle_id`
- **Date column**: `fecha`
- **Incremental window**: 45 días por `fecha`, con `:window_start` / `:window_end`; recarga
  completa semanal
- **Columns**:

| Column | Type | Nullable | Meaning / origin |
|---|---|---|---|
| tipo | text | no | `venta` / `devolucion` |
| detalle_id | bigint | no | id de la línea en su tabla de detalle |
| comprobante_id | bigint | no | id de la proforma o de la nota de devolución |
| fecha | date | no | fecha del documento en America/Caracas |
| empresa, marca, producto, cliente, vendedor | text | no | nombres; «Sin …» cuando falta |
| cantidad | numeric | no | `cantidad` (+) / `cantidad_devolver` (−) |
| costo, costo_total, precio | numeric | sí | costo unitario, costo × cantidad, precio seleccionado |
| total_producto | numeric | no | monto de la línea sin IVA (+ / −) |
| exento, imponible, subtotal, iva, total | numeric | sí | totales del documento, repetidos por línea |

## Acceptance scenarios *(mandatory)*

1. **Given** una proforma con pedido, no anulada, con tres líneas, **Then** hay tres filas `venta`
   con `total_producto` positivo.
2. **Given** una nota de devolución ligada a una proforma, **Then** aparece con cantidad y
   `total_producto` negativos.
3. **Given** una proforma sin pedido, un documento anulado o una nota de descuento, **Then** no
   aparece.
4. **Given** la recarga completa, **Then** el dataset tiene filas desde enero de 2025.
5. **Given** dos corridas sobre la misma ventana, **Then** no hay filas duplicadas.

## Success criteria *(mandatory)*

- SC-001: la suma de `total_producto` de un mes coincide con proformas − devoluciones del ERP.
- SC-002: una corrida incremental termina en menos de 5 minutos.

## Assumptions

- La fuente «Medicalvet» está registrada con lectura sobre el esquema `public`.
