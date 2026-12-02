🇪🇸 Español · 🇬🇧 [English](../RENDERING.md)

# Cómo un reporte se convierte en tablero

[AUTHORING.md](./AUTHORING.md) cuenta cómo se escribe una carpeta; [REPORTS.md](./REPORTS.md)
enumera todos los campos. Esta página es la tercera parte: **qué hace Bizview con el `report.yaml`
que escribiste**, desde que aplicas el proyecto hasta que alguien pasa el puntero por una barra. Cada
afirmación de abajo nombra el archivo que la cumple, para que puedas comprobarla en el código.

La versión corta: tu YAML nunca se convierte en código. Se convierte en una **versión** (un árbol
validado), el motor traduce cada entrada de `views` en **una consulta SQL por periodo**, y el
navegador dibuja el payload con el **layout** que declaraste — o con una tarjeta por vista cuando no
declaraste ninguno.

## El camino en una imagen

```mermaid
sequenceDiagram
    autonumber
    actor A as Autor
    participant Z as Zip inicial
    participant I as Importación
    participant V as Versión
    participant B as Navegador
    participant Api as GET /api/reports/{id}/data
    participant E as Motor
    participant W as Almacén
    participant R as Renderizador
    A->>Z: report.yaml + specs
    Z->>I: un zip
    I->>V: borrador, validado
    V->>V: aplicar: se revisa otra vez, se compone la versión
    B->>Api: periodo, comparación, filtros
    Api->>E: contexto + hash de la selección
    E->>W: una agregación por vista y periodo
    W-->>E: filas
    E-->>Api: payload (vistas, frescura)
    Api-->>B: JSON + ETag
    B->>R: layout.web o tarjetas por defecto
```

Fuente: [docs/assets/rendering.mmd](../assets/rendering.mmd), dibujado como
[rendering.svg](../assets/rendering.svg).

## 1. Aplicar — el YAML entra en una versión

La importación guarda el zip como proyecto **borrador**; aplicar es lo que lo pone en producción. Al
aplicar se valida el árbol otra vez — con el mismo validador que usa la CLI,
`cli/bizview_cli/validate.py` — y solo entonces se compone el proyecto con los demás en una nueva
**versión del espacio de trabajo**: `apply` y `_apply_composed` en
[workspace/service.py](../../backend/app/workspace/service.py). Una versión activa es inmutable, y
por eso todo lo que viene después puede cachear contra su id.

Dos cosas pasan en ese momento y en ningún otro:

- cada reporte se vuelve una **fila de tablero** — id, título, descripción, icono, orden,
  `available` — en `sync_dashboards` ([workspace/service.py](../../backend/app/workspace/service.py));
  un reporte que salió de la versión queda *oculto*, nunca borrado;
- `access.roles` empieza a decidir quién puede abrirlo. Se lee en cada petición, no se guarda:
  `_context` en [api/reports.py](../../backend/app/api/reports.py) rechaza un reporte cuyos roles
  dejan fuera al que pregunta, y `access.grants: true` exige además el permiso por usuario.

Volver atrás (`rollback`, mismo archivo) archiva la versión actual y activa la anterior: los mismos
tableros, los mismos permisos, las definiciones viejas.

## 2. Contexto — los alias se vuelven tablas y columnas

El motor nunca lee tus nombres de `uses` al consultar. `_build_context`
([engine/report.py](../../backend/app/engine/report.py)) resuelve cada alias a
`ds_<integración>.<conjunto>` — `schema_name` en
[engine/datasets.py](../../backend/app/engine/datasets.py) arma el esquema a partir del id de la
integración — y toma los **contratos de columna** de la definición de la integración, así que
`lines.net_amount` se sabe que existe, y se sabe que es numérico, antes de construir ningún SQL.

Ese contexto se memoriza por versión (`cached_context`, mismo archivo): una versión no cambia, así
que la definición parseada y los contratos se construyen una sola vez por proceso. Todavía no corrió
nada.

## 3. Petición — periodo, comparación, filtros

La pantalla llama a `GET /api/reports/{id}/data` con los parámetros que están en la URL:

```text
period=mtd&compare=previous_period&filter.product=A-1&filter.product=B-2
```

`selection` ([engine/report.py](../../backend/app/engine/report.py)) acepta solo lo que el reporte
permite — `periods.allowed`, `compare.allowed` — y `periods.resolve`
([engine/periods.py](../../backend/app/engine/periods.py)) convierte el preset en dos **fechas
locales inclusivas** más el rango de comparación. "Local" es la zona horaria de la instalación:
`_today` en [api/reports.py](../../backend/app/api/reports.py) pregunta a la configuración, no al
navegador, así que la pantalla y el PDF siempre coinciden en qué es "hoy".

Dos valores forman la clave de caché, y los dos se calculan en un solo viaje
(`data_version_and_cached`, [engine/report.py](../../backend/app/engine/report.py)):

- el **hash de la selección** — SHA-256 de los rangos resueltos y los filtros, `selection_hash`;
- la **versión de datos** — `v<id de versión>-r<id de la última corrida exitosa>`, `data_version`.

El payload se guarda en `report_cache` y se responde con `ETag: "<data_version>-<hash>"`
(`_data` y `report_data` en [api/reports.py](../../backend/app/api/reports.py)); una petición que
repite el ETag recibe `304` y no dibuja ninguna consulta. Una carga nueva de la integración cambia
el id de la corrida, así que cambia la clave y la siguiente petición recalcula — esa es toda la
historia de frescura del §6.

## 4. Las vistas se vuelven SQL

Cada entrada de `views` es una agregación por periodo, construida por `aggregate`
([engine/report.py](../../backend/app/engine/report.py)):

- **FROM** — el alias base de `date`, más los joins en el orden en que conectan (`from_clause`); un
  join que no alcanza el alias base es una tarjeta de error, no un producto cartesiano silencioso;
- **WHERE** — `date BETWEEN :start AND :end` y un `expr::text IN (...)` por filtro (`_where`);
- **SELECT** — el fragmento `sql` de cada métrica, revisado contra la lista blanca y regenerado con
  identificadores entre comillas por `expression`, así que lo que corre es la expresión parseada, no
  tu cadena;
- **GROUP BY / ORDER BY / LIMIT** — por posición y por alias de métrica, nunca por texto
  interpolado.

Esta es una sentencia real que el motor produjo para una vista `ranking` (productos por ventas
netas, top 5), capturada del motor, no escrita a mano:

```sql
SELECT "products"."product_code" AS "g0",
       SUM(CASE WHEN "lines"."line_kind" = 'sale' THEN "lines"."net_amount"
                ELSE -"lines"."net_amount" END) AS "m_net_sales"
FROM "ds_ventas_prueba"."sale_lines" AS "lines"
LEFT JOIN "ds_ventas_prueba"."products" AS "products"
       ON "lines"."product_code" = "products"."product_code"
WHERE ("lines"."local_date")::date BETWEEN '2026-09-01'::date AND '2026-09-30'::date
GROUP BY 1
ORDER BY "m_net_sales" DESC NULLS LAST, 1
LIMIT 5
```

Las fórmulas no son SQL: `aggregate` devuelve las métricas SQL y `evaluate` aplica la fórmula sobre
ellas, así que `avg_ticket: net_sales / orders` es una división de dos agregados, y una base cero da
nulo en vez de un error.

Qué pide cada tipo de vista:

| Vista | Consultas por periodo | Resultado |
|---|---|---|
| `kpis` | una agregación, sin agrupar | una fila de métricas |
| `ranking` | una agregación agrupada por la dimensión, ordenada por la métrica y limitada; más el total para el `share`; más una consulta acotada a las claves anteriores | el top N con `share`, `previous` y `change` |
| `trend` | una agregación agrupada por `date_trunc(grain, date)` | un punto por cubo, incluidos los huecos |
| `table` | una agregación agrupada por las dimensiones declaradas, ordenada por la primera métrica | filas y sus columnas |

La comparación es una segunda corrida sobre el rango anterior, emparejada por clave: `ranking` pide
exactamente las claves que devolvió, `trend` empareja cubo por cubo, `kpis` compara la única fila.
`change` ([engine/periods.py](../../backend/app/engine/periods.py)) convierte el par en un porcentaje
y marca la base cero como *nuevo* en vez de inventar un 100 %.

Un reporte con `materialize: daily` no lee el conjunto cuando su resumen está fresco: `routed`
([engine/report.py](../../backend/app/engine/report.py)) cambia el FROM por la tabla del resumen —
`mv_<id del reporte>` (los guiones se vuelven guiones bajos), una fila por día y dimensión, mantenida por
[engine/rollup.py](../../backend/app/engine/rollup.py) — y `_raw_on_missing` vuelve al camino crudo
(marcando el resumen como viejo) si desapareció la tabla o una columna.

El aislamiento, porque el mismo código corre para cada cliente: las sentencias corren en una
transacción de solo lectura con límite de 15 s, los valores viajan como literales de psycopg, las
vistas del reporte se calculan de cuatro en cuatro (`PARALLEL_VIEWS`), y **una vista que falla es
solo esa tarjeta** (`_run_view`, `_failed_view`); una vista sin nada lo dice (`_mark_empty`) en vez
de verse rota.

## 5. Dibujar — layout, tarjetas, formatos

El navegador pide la definición (`GET /api/reports/{id}`) y los datos, y después
[ReportViews.tsx](../../frontend/src/components/report/ReportViews.tsx) decide:

- **hay layout declarado** (`layout.web`):
  [LayoutRenderer.tsx](../../frontend/src/components/report/LayoutRenderer.tsx) dibuja la rejilla de
  12 columnas y cada componente se ata a una vista **por id** (`resolveView`), con `metric`,
  `x`/`series`, `category`/`value` eligiendo qué lee de ella. El span, la altura mínima y los tokens
  del tema son el contrato del layout (026); los avisos de validación viajan en `layout_problems`
  (`engine/report.py`) solo a quien puede editar el proyecto, y el tablero nunca los imprime (063b);
- **sin layout**: una tarjeta por defecto por vista, en el orden del payload, cada tipo con la suya.

Los números se formatean **en el navegador**: `format:` (`number`, `integer`, `currency`, `percent`)
y la moneda de la instalación pasan por
[numbers.ts](../../frontend/src/lib/numbers.ts), así que un valor se lee `84.401,05 USD` en español y
`84,401.05 USD` en inglés. El PDF usa las mismas reglas del lado del servidor (`fmt` en
[reports/pdf.py](../../backend/app/reports/pdf.py)) sobre el *mismo* payload, y los bloques
`layout.pdf` cuando el reporte los declara — por eso el papel y la pantalla no pueden contradecirse.

La URL guarda el estado: `period`, `compare`, `from`/`to`, `filter.<dimensión>` y, en una tarjeta
ampliada, `ampliar=<id del componente>` ([reportQuery.ts](../../frontend/src/lib/reportQuery.ts)). El
modo TV ignora `ampliar`, así que un enlace compartido no puede dejar un televisor atrapado en un
diálogo.


## Cross-filter (feature 063, convergencia 063b)

Un clic en una marca se convierte en un parámetro normal `filter.<dimension>=<valor>`; el motor lo ve
en `selection` y todas las vistas se agregan con él. Un clic normal **acumula**: otro valor de la misma
dimensión se suma a la selección (`IN`) y un valor de otra dimensión abre un segundo filtro (`AND`);
`interactions.cross_filter_mode: replace` recupera el clic de selección única. Una dimensión puede
declarar `key: <sql>`; el filtro lo usa y la vista sigue mostrando `sql`.

Solo la tarjeta donde se pulsó conserva sus datos sin filtrar por su propia dimensión. La petición de
datos la nombra con `source.<dimension>=<id del componente>`, así que el payload lleva
`source_views[dimension][view id]`, calculada con todos los filtros **menos las dimensiones de esa
tarjeta**; todas las demás tarjetas —incluida otra de la misma dimensión— reciben la vista filtrada. El
parámetro no forma parte de la URL compartida: al recargar o abrir un enlace no hay `source.`, así que
todas las tarjetas se filtran y los chips muestran el estado. Un componente con `cross_filter: ignore`
lee `ignore_views[view id]`.

## Ver como tabla (feature 064)

La tabla de una tarjeta se construye en el navegador con la vista que el payload ya trae; abrirla no
hace ninguna petición. `?tabla=<id del componente>` la nombra, sola o junto a `ampliar`. **Ver todas
las filas** pide la misma selección con `full=1`, que eleva el `limit` de ranking/tabla a 1.000 y
marca `truncated` en las vistas, bajo una clave de caché propia (`<hash de selección>:full`). El
modelo vive en [dataTable.ts](../../frontend/src/lib/dataTable.ts); el diálogo reutiliza `CardDialog`
y su trampa de foco.

## Porcentajes honestos (feature 065)

Cada porcentaje que muestra una tarjeta `ranking` o `table` es una participación sobre el **total
general de la selección filtrada**, no sobre las filas que caben: el payload lleva `total` — un valor
por métrica — y `previous_total` cuando corre una comparación. Un `limit` recorta las filas, nunca el
denominador, y un cross-filter mueve el total con el filtro.

Un `pie` o `donut` con `top_n` agrupa el resto en «Otros» por resta, nunca sumando filas truncadas:
`Otros = total − sum(top_n)`. No hay «Otros» cuando ese resto es ≤ 0, las categorías
negativas quedan fuera del anillo y fuera de la leyenda (feature 067: `negatives: hide`, por defecto),
y las porciones y «Otros» dividen por el mismo `total` —por eso pueden sumar algo más de 100 % cuando
hay negativas—. En ese caso la leyenda de la tarjeta dice su importe neto
(`Incluye devoluciones netas por −1.234,56 USD; ver la tabla`) y abre la tabla paginada ordenada
ascendente. `negatives: list` muestra hasta cinco categorías y `y N más`. Por eso `top_n` ya no necesita un `limit` de la vista lo bastante grande, y el viejo aviso
`layout_chart_unsuitable` por `top_n < limit` desapareció. Un `total` de cero o nulo da una
participación `null`, nunca `Infinity` ni `NaN`.

## Dos métricas en una tarjeta (feature 065)

Una vista `ranking` declara su segunda métrica como `metrics: [principal, secundaria]` (o `metric:`
más `secondary:`); un componente `pie`, `donut`, `bar` o `asset` — y un bloque `chart` o `table` del
PDF — declara `secondary:` y lee ese par de su vista. La tarjeta sigue dibujando la geometría
principal: la secundaria es un acompañante de texto, y la fila de la leyenda, el chip de valor, «Ver
como tabla» y la leyenda del PDF dicen `<valor principal> (<participación> %) · <valor secundario>
(<participación> %)`. El payload ya lleva los dos valores y las dos participaciones de cada fila
(`secondary_value`, `secondary_share`), así que la segunda cifra no cuesta otra petición, y el
validador solo admite `secondary` en esos cuatro tipos de componente web y en los bloques
`chart`/`table` del PDF.

## Columnas de participación en una tabla (feature 065)

`shares: true` en un componente `table` o en un bloque de tabla del PDF añade una columna `%` tras
cada métrica aditiva — un agregado `sql`, no una `formula` — y la fila de totales imprime 100 % en
esas columnas. Cada cabecera ordena al pulsarla (ascendente, descendente y luego el orden
declarado); `sort:` es solo el orden inicial. El diálogo y el PDF construyen la misma tabla con el
`total` y `columns[].additive` del payload, sin ninguna consulta nueva.

## Diálogo de tabla: participaciones, totales y leyenda (feature 067)

`viewDataTable` construye, para una vista `ranking` o `table`, una columna de valor y una de
participación por métrica aditiva (el `additive` de la definición, una métrica `sql`) y, cuando el
payload las trae, `Anterior` y `Variación`; las participaciones dividen por el `total` del payload,
nunca por las filas listadas. La fila de totales es un `tfoot` fijo al pie del área con scroll del
diálogo (`sticky bottom-0`) y nunca forma parte de las filas ordenadas; una búsqueda calcula encima
la fila `Subtotal de la búsqueda`. Una vista truncada imprime
`Mostrando 25 de 143 · los totales incluyen todas las filas` con el `row_count` (el tamaño de la
selección, que el motor añade solo cuando la lista se recortó) y las filas dibujadas del payload; sin
`row_count` imprime la leyenda sin denominador. `interactions.data_table_shares: false` quita las
columnas de participación y mantiene la fila de totales. La exportación CSV mapea cada columna de
participación a `pct_<métrica>` con una fracción (`0,073`) y añade la fila de totales.

El ajuste de la cifra vive en [fitText.ts](../../frontend/src/lib/fitText.ts) (el cálculo puro) y
[useFitText.tsx](../../frontend/src/lib/useFitText.tsx) (la medición con `ResizeObserver`); el
indicador mide su texto SVG con `getComputedTextLength()` y cae a una estimación.

El diálogo de una vista `ranking` o `table` no lee el payload en memoria: pide a la puerta de datos
`table=1` más `view=<id>` (o `view_index=<n>`), `component=<id de la tarjeta>`, `page`, `size`,
`sort`, `dir` y `q`, sobre la consulta de selección del propio tablero (`period`, `compare`,
`filter.*` y `source.*`), y el motor responde una página de la selección **completa** —ignorando
`limit` y `top_n`— con `row_count`, `total`, `previous_total` y, al buscar, el `subtotal`. Obedece a
la 063b como un gráfico: cuando `source.<dimensión>` nombra esta tarjeta, el motor calcula la tabla
sin el filtro de esa dimensión (todos sus valores, los seleccionados marcados por el web); cualquier
otra tarjeta queda acotada por el filtro. Pulsar una fila llama al `toggle` de la tarjeta con su id
como fuente, y `apply` conserva `?tabla=`/`?ampliar=` en la dirección para que el diálogo se refresque
en el sitio en vez de cerrarse. El camino del motor es `dialog_table` en
`backend/app/engine/report.py`, con un tope de 50.000 filas (`truncated` por encima). Los reportes
directos conservan el tope de filas de su fuente BI-ready y paginan lo que el motor pudo leer. Copiar y
el CSV recorren todas las páginas en lotes de 500, así que exportan la tabla completa, nunca la página
visible. `CardDataTable` en memoria queda para los diálogos de KPI y de tendencia.

## Ajustes de dibujo (feature 065)

Los arreglos de dibujo leen un solo juego de tokens (`frontend/src/index.css`, expuestos por
`frontend/tailwind.config.js`): `--text-card-title` vale `1.125rem` y `1.25rem` desde 1024 px
(`text-lg` → `text-xl`), `--text-kpi-value` es `clamp(24px, 2vw, 36px)` en todos los pasos
(feature 067: 36 px a 1920 px, a propósito menor que la escala de la 065), y la etiqueta del KPI y la
fila de comparación leen `--text-kpi-label` y `--text-kpi-compare` (18 px y 16 px en `grande`, `600`
desde `--weight-kpi-label`). La cifra nunca se envuelve: se encoge hasta un suelo de 20 px y solo por
debajo pierde un paso de precisión del formato compacto; después se recorta y el valor completo queda
en el título. Un gráfico de barras horizontales usa una banda `clamp(12px, …, 28px)` y un
área de `rows × band + gaps`, acotada por la tarjeta, así que pocas categorías nunca la estiran; el
chip de valor se dibuja en un portal sobre `document.body` (o dentro del diálogo maximizado) con
`--z-overlay: 60`, así que una tarjeta con `overflow: hidden` no puede recortarlo.

## Tamaño de texto del tablero (feature 065)

El área del reporte lleva un solo atributo `data-text-size` — `normal`, `grande` o `muy_grande` — y
los tokens de abajo cuelgan de él (`frontend/src/index.css`), así que las tarjetas, los gráficos, las
tablas y el diálogo maximizado siguen el mismo paso. `grande` es el valor por defecto del producto y
la escala que dibujó la funcionalidad base; `normal` es la escala anterior; `muy_grande` es un paso
por encima.

| Paso | Etiqueta del KPI y fila de comparación | Título de tarjeta y de gráfico | Eje / leyenda del gráfico |
|---|---|---|---|
| `normal` | 13 px, medium | `1.125rem` (`text-lg`) | 11 px / `0.875rem` |
| `grande` | etiqueta 18 px, fila de comparación 16 px, semibold | `1.125rem`, y `1.25rem` desde 1024 px (`text-lg` → `text-xl`) | 11 px / `0.875rem` |
| `muy_grande` | 22 px, semibold | `1.5rem` (`text-2xl`) | 13 px / `1rem` |

El valor del KPI es `clamp(24px, 2vw, 36px)` en todos los pasos (feature 067), y la cifra
«antes …» de la fila de comparación va en tinta y con cifras tabulares, así que se alinea con la píldora de variación. En
teléfonos por debajo de 480 px el paso se recorta uno hacia abajo — `grande` dibuja los tamaños de
`normal` y `muy_grande` los de `grande` — así que una tarjeta de 360 px nunca desborda; `normal` es
el suelo. El `appearance.text_size` del reporte se resuelve sobre el valor de la instalación, y la
elección del lector en Parámetros sobre ambos. El PDF se dibuja en el servidor y no cambia, y un
enlace compartido o un widget conservan el paso del reporte porque ninguno lleva la elección del
lector.

## 6. Frescura — cuándo cambian los números

| Lo que ves | Qué pasó |
|---|---|
| "Datos actualizados …" | el `freshness.updated_at` del payload: la última carga exitosa de las integraciones que lee |
| la página se refrescó sola | el auto-refresco consultó `GET /api/reports/{id}/version` y encontró otra `data_version` ([autoRefresh.ts](../../frontend/src/lib/autoRefresh.ts)) |
| cifras de ayer, con etiqueta | `materialize: daily` leyó la foto guardada de ese día ([engine/snapshot.py](../../backend/app/engine/snapshot.py)) |
| un aviso de datos viejos | un reporte directo no pudo llegar a su fuente; se muestran las últimas cifras con su hora ([freshness.ts](../../frontend/src/lib/freshness.ts)) |

Un reporte de conjuntos está **tan fresco como su última carga**: el worker escribe en
`ds_<integración>.<conjunto>`, la corrida queda registrada, y la siguiente petición ve un id de
corrida nuevo y recalcula. Nada más caduca.

## Qué controla cada clave en tiempo de ejecución

| Clave | Qué decide | Quién la lee |
|---|---|---|
| `date` | la columna sobre la que filtra el rango, y el alias base de los joins | `date_expression`, `from_clause` |
| `periods` | qué presets se aceptan y con cuál abre el reporte | `selection`, `ReportDefinition` |
| `compare` | si corre un segundo rango, y cuál | `selection`, `periods.previous_range` |
| `filters` | qué parámetros `filter.<dimensión>` se leen, y la lista del `IN` | `selection`, `_where` |
| `metrics.sql` | el fragmento SQL que se agrega | `expression`, `aggregate` |
| `metrics.formula` | un valor calculado después de los agregados | `evaluate` |
| `views.limit` | cuántas filas devuelve un ranking o una tabla | `view_ranking`, `view_table` |
| `layout.web.span` | cuántas de las doce columnas toma la tarjeta | `LayoutRenderer` |
| `materialize` | si se lee el resumen en vez del conjunto | `routed`, `rollup` |
| `access` | quién puede abrir el tablero, y si hace falta además un permiso | `_context` |

## Dónde mirar cuando no dibuja

- **Una tarjeta dice "sin datos"** — el rango está vacío para esa vista; el mensaje nombra los
  conjuntos vacíos cuando lo está el conjunto entero (`_empty_refs`).
- **Una tarjeta muestra un error con una referencia** — esa vista falló y las demás no; la
  referencia ata la tarjeta con sus líneas en el registro del servidor (`render_reference`).
- **El tablero se ve distinto del YAML** — la validación rebajó parte del layout; el panel
  **Problemas** del editor de proyecto dice qué componente y por qué. El tablero no imprime esos
  avisos (063b).
- **Los números están viejos** — mira la última corrida de la integración: su id es parte de
  `data_version`.

## Relacionados

- [AUTHORING.md](./AUTHORING.md) — la carpeta, la petición, las nueve comprobaciones.
- [REPORTS.md](./REPORTS.md) — todos los campos de una integración y de un reporte.
- [IMPORT.md](./IMPORT.md) — qué hacen la importación y el aplicar, paso a paso.
- En la app: **Ayuda → Crear con tu IA → Cómo se dibuja un tablero**
  ([Abrir Ayuda → Crear con tu IA](app:/ayuda)).
