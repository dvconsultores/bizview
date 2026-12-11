# Reporte «ventas-marca»: total vendido y top 10 por unidades y por monto

**Tipo**: reporte

**Status**: Approved

**Created**: 2026-11-05 · **Revisado**: 2026-12-01

**Input**: "Todos los rankings como dona, top 10 con «otros» correcto, porcentaje sobre el total, monto y unidades en cada bloque, tarjetas de comparación más grandes, trimestre contra el mismo trimestre del año anterior, filtros en cascada."

## Purpose *(mandatory)*

Ver cuánto se vendió en el período y quién lo movió: cuatro cifras grandes con variación y, para
marcas, productos, clientes y vendedores, dos donas (unidades y monto) con su tabla de detalle.

## Clarifications

- Q: ¿Qué gráficos? → A: ocho donas, top 10 más «Otros»: Marcas / Productos / Clientes /
  Vendedores, cada uno «por unidades top 10» y «por monto top 10».
- Q: ¿Base del porcentaje? → A: el total de la vista filtrada. Cada dona carga hasta 500
  categorías y agrupa de la 11 en adelante en «Otros»; con más de 500 categorías el resto queda fuera hasta que el producto calcule «Otros» contra el total (065).
- Q: ¿Monto y unidades juntos? → A: en «Ver como tabla» de cada dona, que muestra monto y
  unidades de cada categoría. No hay tablas fijas en el tablero.
- Q: ¿Filtros en cascada? → A: filtro cruzado: al pulsar una marca todo el tablero queda en esa
  marca y la dona de productos muestra su top; lo mismo vendedor → clientes.
- Q: ¿Trimestre contra el año anterior? → A: Período «Trimestre en curso» + Comparar con «Año
  anterior»; también rango personalizado.

---

## Report *(only for Tipo: reporte)*

**Uses**: `f → ventas-medicalvet.ventas`

**Audience / access**: admins y usuarios con acceso al tablero

### Metrics

| Id | Label | Definition (exact) | Format | Better |
|---|---|---|---|---|
| ventas_netas | Ventas netas | `sum(f.total_producto)` | currency | higher |
| ventas_brutas | Ventas brutas | `sum(total_producto)` donde `tipo = 'venta'` | currency | higher |
| devoluciones | Devoluciones | `sum(-total_producto)` donde `tipo = 'devolucion'` | currency | lower |
| unidades | Unidades | `sum(f.cantidad)` | integer | higher |
| documentos | Proformas | `count(distinct comprobante_id)` donde `tipo = 'venta'` | integer | higher |
| ticket | Ticket promedio | `ventas_netas / documentos` | currency | higher |

### Dimensions and filters

| Id | Label | Definition |
|---|---|---|
| marca | Marca | `f.marca` |
| producto | Producto | `f.producto` |
| cliente | Cliente | `f.cliente` |
| cliente_vendedor | Cliente · Vendedor | `f.cliente || ' · ' || f.vendedor`: el cliente con el vendedor de la venta; es la categoría de las donas de clientes |
| vendedor | Vendedor | `f.vendedor` |
| empresa | Empresa | `f.empresa` |

Filtros: empresa, vendedor, marca, producto, cliente (también por clic: filtro cruzado).

### Views

- `resumen` (kpis).
- Por cada dimensión: `<dim>_unidades` y `<dim>_monto` (tabla con las dos métricas, ordenada por
  la primera, 25; «Ver como tabla» ofrece «Ver todas las filas» y traerá todo por defecto con 067).

**Periods**: mes en curso por defecto; hoy, ayer, 7 días, mes anterior, trimestre, año, 12 meses,
personalizado · **Comparison**: período anterior o año anterior · **PDF export**: sí.

### Layout

Web: 4 KPI en una fila · por cada dimensión: título, dona por unidades y dona por monto. PDF: A4 vertical con las ocho donas.

## Acceptance scenarios *(mandatory)*

1. **Given** el mes en curso, **Then** los cuatro KPI muestran valor y variación.
2. **Given** la dona «Marcas por monto top 10», **Then** muestra diez marcas y «Otras marcas» con
   el resto de las marcas cargadas, y los porcentajes suman 100 %.
3. **Given** un clic en una marca, **Then** KPI, y donas quedan filtrados por esa marca.
4. **Given** Período «Trimestre en curso» y Comparar «Año anterior», **Then** los KPI comparan
   contra el mismo trimestre de 2025.

## Success criteria *(mandatory)*

- SC-001: `ventas_netas` del período coincide con la suma de `total_producto` del dataset.
- SC-002: en un teléfono no hay desplazamiento horizontal.

## Decisiones tomadas

- [reporte] Clientes y vendedores «por unidades» (antes por número de proformas).
- [reporte] Sin jerarquía de marcas en los datos: el desglose marca → producto y vendedor →
  cliente se hace con el filtro cruzado.

## Assumptions

- La integración `ventas-medicalvet` está aplicada con datos desde 2025.
