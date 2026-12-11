# R2BOX · datos del box

**Tipo**: integracion
**Status**: Approved

**Created**: 2026-12-04

**Input**: "¿Cuánto entra y cuánto sale del box, y en qué se va el dinero?"

## Purpose *(mandatory)*

¿Cuánto entra y cuánto sale del box, y en qué se va el dinero? Lo leen los dueños y la administración del box para decidir precios, gastos, horarios y acciones de retención.

## Clarifications

- P: ¿En qué moneda se muestran las cifras? → R: en USD; los bolívares se convierten con la tasa escrita en la hoja.
- P: ¿De dónde salen los datos? → R: de la pestaña Movimientos de la hoja «R2 Operativo».

---

## Integration *(only for Spec type: integration)*

**Data source**: R2BOX (Google Sheets, hoja «R2 Operativo»)

**Schedule**: cada hora (`0 * * * *`)

**Time zone for business dates**: America/Caracas

**Datos personales**: ninguna

### Datasets

#### movimientos

- **What one row is**: un movimiento de dinero (ingreso, egreso o cambio de moneda) de la pestaña Movimientos.
- **Included / excluded**: entran las filas con fecha, tipo y monto; los cambios de moneda se cargan con tipo «cambio» y no suman como ingreso ni gasto.
- **Primary key**: movimiento_id
- **Date column**: fecha
- **Incremental window**: recarga completa en cada ejecución
