# Plan: 002-ventas-marca

**Spec**: [spec.md](./spec.md)

## Artefactos

- `reports/ventas-marca/report.yaml`: seis métricas, cinco dimensiones, nueve vistas (1 kpis, 8 tabla con monto y unidades), layout web (4 kpi, 8 donut) y PDF (kpi_row + 8 donas).

## Decisiones

- Vistas de tabla con `limit: 25`: con más filas la dona lista bajo la leyenda todas las categorías negativas (devoluciones) y desborda la tarjeta; se sube cuando 067 lo corrija y donas con `top_n: 10` para que «Otros» agrupe el resto.
- Período por defecto mes en curso; trimestre y año anterior disponibles en Parámetros.

## Verificación

- `bizview validate --write-lock` sin errores (los avisos `layout_chart_unsuitable` son esperados: «Otros» es intencional).
