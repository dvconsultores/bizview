# R2BOX

**Tipo**: reporte
**Status**: Approved

**Created**: 2026-12-04

**Input**: "¿Cuánto ingresó y cuánto se gastó en el año, en el mes y en el mes en curso, y en qué se va el dinero?"

## Purpose *(mandatory)*

¿Cuánto ingresó y cuánto se gastó en el año, en el mes y en el mes en curso, y en qué se va el dinero? Lo leen los dueños y la administración del box para decidir precios, gastos, horarios y acciones de retención.

## Clarifications

- P: ¿En qué moneda se muestran las cifras? → R: en USD; los bolívares se convierten con la tasa escrita en la hoja.
- P: ¿De dónde salen los datos? → R: de la pestaña Movimientos de la hoja «R2 Operativo».

---

## Report *(only for Spec type: report)*

**Datasets**: r2box.movimientos

**Metrics**: ingresos, egresos, resultado, margen, las mismas del mes en curso, membresías, nómina, alquiler y su peso sobre los ingresos.

**Filters**: tipo, categoría, moneda.

**Datos personales**: ninguna
