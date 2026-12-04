🇪🇸 Español · 🇬🇧 [English](../AUTHORING.md)

# Autoría de un proyecto de Bizview

Bizview ejecuta lo que escribes; no lo escribe. Este documento es el contrato completo: la carpeta,
la petición, los esquemas, las reglas, el paso de validación y un ejemplo completo al final.

Puedes seguirlo a mano, o entregarle el paquete a cualquier IA: el `PROMPT.md` del paquete dice las
mismas reglas en la forma que un agente necesita.

## 0. El paquete inicial

No tienes que escribir la carpeta desde cero. **Proyectos → Nuevo proyecto → Descargar paquete
inicial** construye `bizview-starter-<identificador>.zip` en el servidor, y ese zip es la carpeta que
describe el §2 con el nombre que escribiste, el idioma que elegiste y, cuando eliges una, la
estructura de la fuente.

```text
PROMPT.md            las reglas para tu IA, autocontenidas: funcionan pegadas en un chat
REQUEST.md           la petición que rellenas
project.yaml         nombre, identificador, fecha de creación
specs/001-<slug>/    la spec, el plan y las tareas de la integración (kind: integration)
specs/002-<slug>-reporte/   la spec propia del reporte (kind: report)
integrations/<id>/   integration.yaml + queries/example.sql (se omite en un reporte directo)
reports/<id>/        report.yaml
sources/<name>/      structure.md + structure.json, cuando se eligió una fuente
.bizview/            schemas/*.json y preset.yaml: lo que comprueba el validador
CONTENIDO.md / CONTENTS.md            para qué sirve cada archivo, en español y en inglés
QUE-HACE-BIZVIEW.md / WHAT-BIZVIEW-DOES.md   qué hacen importar y aplicar, en ambos idiomas
CLAUDE.md, AGENTS.md                 el texto de PROMPT.md para herramientas que leen una carpeta
```

El proyecto renderizado valida sin errores: lo que queda por escribir está marcado `REEMPLAZA` /
`REPLACE`. `make starter-template` publica el mismo paquete con marcadores como
[bizview-starter-template.zip](../../bizview-starter-template.zip), y
`bizview init project "<nombre>" [--source <s>]` lo escribe desde una terminal. Una sola fuente, tres
salidas.

### Pegarlo en un chat

`PROMPT.md` está escrito para sobrevivir a un copiar y pegar: pégalo, pega el `REQUEST.md` relleno,
pega `sources/<nombre>/structure.md` cuando tengas uno y pide el proyecto. La respuesta debe ser **un
zip con los archivos del proyecto en la raíz**. Con una herramienta de código, abre la carpeta en su
lugar: `CLAUDE.md` y `AGENTS.md` llevan las mismas reglas.

## 1. Los cinco pasos

| # | Paso | Pantalla o comando |
|---|---|---|
| 1 | Añadir la fuente | **Fuentes de datos → Nueva**, luego **Probar** |
| 2 | Generar su estructura | **Estructura → Generar estructura**, o `bizview describe "<fuente>" --pack --out .` |
| 3 | Descargar el paquete inicial | **Proyectos → Nuevo proyecto → Descargar paquete inicial**, o `bizview init project "<nombre>"` |
| 4 | Rellenar `REQUEST.md` y dárselo a tu IA | cualquier chat o herramienta de código |
| 5 | Importar el zip y aplicar | **Proyectos → Importar proyecto**, luego **Aplicar** |

`bizview validate` es opcional y el producto nunca se lo salta: la importación ejecuta el mismo
validador antes de escribir el borrador.

`bizview describe` imprime solo estructura — nombres de tablas, nombres de columnas, tipos, conteos
de filas. Nunca devuelve filas, y ninguna credencial aparece jamás en su salida.

Feature 052: el mismo contenido está en la página de la fuente — **Fuentes de datos → «fuente» →
Estructura** — con **Descargar estructura (.md)** y **(.json)**, o desde la terminal. Pulsa primero
**Generar estructura con IA** y el paquete lleva las tablas lógicas, los campos, las relaciones y las
notas que la IA de un autor necesita (ver [REPORTS.md](REPORTS.md)).

```bash
bizview describe "Origen ERP" --pack --out .   # escribe sources/<name>/structure.md + structure.json
```

Los dos archivos son del paquete: `structure.md` sigue la plantilla de
`pack/bizview-starter-pack/bizview-starter/sources/<nombre>/structure.md`, y `structure.json` lleva
el mismo contenido con una cabecera `pack`. Tus notas en **Observaciones** y las marcas de datos
personales viajan en los dos.

## 2. La carpeta

```text
mycompany/                          el espacio de trabajo, uno por organización
├── bizview.yaml                    manifiesto: el nombre
├── bizview.lock                    escrito por `bizview validate --write-lock`
├── REQUEST.md                      qué quieres, para quién y con qué filtros
└── projects/<slug>/                un proyecto BI por carpeta
    ├── project.yaml                nombre, identificador, descripción
    ├── specs/NNN-<nombre>/         spec.md (+ plan.md, tasks.md, checklists/)
    ├── integrations/<id>/          integration.yaml + queries/*.sql | requests/*.yaml
    ├── reports/<id>/               report.yaml
    ├── distributions/<id>.yaml     envíos programados (destinatarios solo por rol)
    └── assets/                     imágenes que muestra un reporte (PNG/JPEG/WebP/SVG)
```

Un **proyecto** es lo que Bizview importa, aplica y versiona. Su `slug` son letras minúsculas,
dígitos y guiones.

## 3. La petición

`REQUEST.md` es para ti y para tu IA; el producto nunca lo lee. Una página:

```md
# Panorama cripto

## Pregunta
¿Cómo está el mercado cripto en la última captura y cómo se movió en la ventana?

## Lector
El operador desde el móvil, a primera hora de la mañana.

## Decisiones
- Ranking por capitalización, los diez primeros.
- Miedo y codicia e índice altseason como dos tarjetas de cifras.
- Dinero en USD.

## Fuera de alcance
- Precios históricos más allá de la ventana.
- Datos personales: ninguna de estas fuentes tiene.
```

## 4. La especificación

Cada carpeta de proyecto lleva **specs ligeras**. `spec.md` es el único archivo obligatorio:

```md
# Mercado cripto

**Tipo**: integracion
**Status**: Approved

Carga cada 30 minutos la última captura del mercado: capitalización, volumen, dominancia,
miedo/codicia y el índice de altseason.

**Fuente**: CoinMarketCap
**Tablas**: assets, global_metrics, fear_greed, altcoin_season
```

- La línea de tipo es `**Tipo**: fuente | integracion | reporte | distribucion` (también se acepta
  `**Type**: source | integration | report | distribution`).
- `**Status**: Approved` es lo que permite que existan artefactos: sin spec aprobada, no hay
  artefacto.
- `plan.md`, `tasks.md`, `research.md`, `data-model.md`, `quickstart.md` y `checklists/*.md` son
  opcionales en un proyecto importado. Úsalos cuando el trabajo sea lo bastante grande para
  planificarlo.
- Los números son de tres dígitos por proyecto, consecutivos y nunca se reutilizan.

## 5. Los artefactos

### Integración — `integrations/<id>/integration.yaml`

```yaml
id: mercado-cripto               # único en todo el espacio de trabajo
spec: specs/001-mercado-cripto   # la spec que lo posee, dentro de este proyecto
source: CoinMarketCap            # el nombre de la fuente en Bizview
schedule: "*/30 * * * *"         # cron, en la zona horaria de la instalación salvo que `timezone:` diga otra
datasets:
  assets:
    primary_key: [snapshot_at, symbol]
    date_column: snapshot_at
    columns:
      snapshot_at: {type: timestamptz, nullable: false}
      symbol: {type: text, nullable: false}
      price: {type: numeric}
    extract: {query: queries/assets.sql}
    incremental: {mode: full}
```

- Una instrucción de solo lectura por archivo en `queries/` (un único `SELECT` o `WITH`, sin cadenas
  con `;`).
- `incremental.mode: full` reemplaza la ventana; `incremental.mode: window` conserva lo que hay y
  añade.
- Una fuente REST/SOAP usa `requests/*.yaml` en lugar de SQL.
- Nunca una credencial y nunca una fila de datos reales en el repositorio.

### Reporte — `reports/<id>/report.yaml`

```yaml
id: panorama-cripto
spec: specs/002-panorama-cripto
title: Panorama cripto
uses:
  assets: mercado-cripto.assets
date: assets.snapshot_at
metrics:
  market_cap: {label: Capitalización, format: currency, better: higher, sql: sum(assets.market_cap)}
dimensions:
  symbol: {label: Moneda, sql: assets.symbol}
views:
  - {id: kpis, type: kpis, metrics: [market_cap]}
  - {id: tabla, type: table, dimensions: [symbol], metrics: [market_cap], limit: 10}
```

- `uses` asigna un alias local a `<id-de-integración>.<conjunto>`; `sql` lo lee como `alias.columna`.
- Una métrica puede ser `sql` o una `formula` sobre otras métricas.
- `views` es lo que ve el lector: `kpis`, `trend`, `ranking`, `table`, `gauge`, `index`, `share`,
  `asset`.
- `labels` imprime los números de forma permanente: `true` en un `bar`, `line` o `area` pone el valor
  al final de cada marca (se oculta cuando no cabe); `values`, `percent` o `both` en un `pie`/`donut`
  elige lo que imprime cada porción. Sin él, los valores aparecen al pasar el puntero o al tocar, en
  una ficha con el nombre, el valor y la participación.
- Un reporte sobre una tabla existente sin ETL declara `direct:` en lugar de `uses:` (ver
  [REPORTS.md](REPORTS.md) para el contrato de fuente directa). Cuando la fuente es
  **apta para BI** (el superusuario declaró lo que expone) una tabla no necesita lista de columnas:
  escribe `alias: esquema.objeto` y las columnas vienen de la estructura propia de la fuente,
  exactamente lo que te muestra el paquete de estructura.

  ```yaml
  direct:
    source: Almacén ventas
    tables:
      v: reporting.v_ventas_dia     # columnas leídas de la fuente
      p: reporting.dim_producto
  joins:
    - {left: v.producto_id, right: p.id}
  date: v.fecha
  materialize: none               # none | daily (daily: la cifra se guarda una vez al día)
  ```

  La declaración es toda la verdad: un objeto fuera de ella se rechaza al validar, y otra vez
  cuando el reporte se renderiza. Elige una integración en su lugar cuando el origen sea
  transaccional, cuando necesites historial, uniones entre fuentes o transformación pesada: una
  fuente apta para BI es para datos que otro proceso ya dio forma.

### Distribución — `distributions/<id>.yaml`

```yaml
id: envio-semanal
spec: specs/003-envio-semanal
report: panorama-cripto
subscriptions:
  - frequency: weekly
    weekday: 1
    hour: 7
    period: mtd
    recipients: {roles: [admin], lists: ["Gerencia comercial"]}
    attach_pdf: true
    link_days: 7
```

Los destinatarios son **roles** y **nombres de listas**, nunca direcciones: un proyecto vive en Git, y
una lista de clientes es dato personal de la instalación (constitución II). `lists:` nombra las listas
de correo creadas en **Listas de correo** — el mismo nombre puede existir como lista personal de
alguien y como compartida, y gana la compartida. Al aplicar, un nombre que no existe en la instalación
se rechaza y el mensaje lo nombra, así el proyecto sigue diciendo lo que necesita. El validador
rechaza cualquier `@` dentro de `recipients:`: *las direcciones no se permiten en una distribución;
nombra una lista*.

### Imágenes — `assets/`

Un reporte muestra imágenes de dos formas:

```yaml
images:
  coins: {folder: assets/coins, key: symbol, fallback: initial}
  logos: {column: assets.logo_url, key: symbol, fallback: initial}
```

- `folder:` lee el archivo llamado como la clave de la fila dentro del proyecto (`BTC.png`,
  `btc.jpg`, `BTC.webp`, `BTC.svg`), ≤ 300 KB cada uno y ≤ 25 MB por proyecto, y viaja en la
  exportación.
- `column:` nombra una columna cuyo valor es una URL: el worker la descarga una vez, la guarda en la
  caché de imágenes de la instalación (90 días por defecto) y reescribe el valor, así que el móvil
  del lector nunca llama al tercero.
- Sin archivo, o con `fallback: none`, la tarjeta dibuja la inicial y un color de la paleta.

## Filtrar haciendo clic (feature 063, convergencia 063b)

Cualquier marca que represente **un valor de una dimensión** filtra el tablero al pulsarla: barra,
porción, fila de ranking, celda de una columna de dimensión o tarjeta de `asset`. El filtro es el
mismo de la hoja Filtros (`filter.<dimension>=<valor>`), así que la URL, el PDF/CSV y el correo lo
conservan.

Un clic normal **acumula** (el comportamiento por defecto desde 063b): otro valor de la misma
dimensión se suma a la selección (`IN`), un valor de otra dimensión abre un segundo filtro (`AND`) y
pulsar un valor ya elegido quita solo ese valor. Ctrl/Cmd-clic y la pulsación larga son el mismo
gesto. `cross_filter_mode: replace` recupera el clic de selección única de 063, en el que un valor de
otra dimensión reemplazaba el anterior.

Solo la tarjeta donde se pulsó conserva sus datos sin filtrar por su propia dimensión (resalta las
marcas elegidas y atenúa el resto); **todas las demás tarjetas se filtran**, incluida otra tarjeta de
la misma dimensión. La fila de chips muestra el estado y **Limpiar** quita todos los filtros. «Otros»,
los totales y la tendencia no se pulsan.

```yaml
interactions:
  cross_filter: true          # por defecto; false apaga el clic en todo el reporte
  cross_filter_mode: add      # por defecto; replace = un clic normal sustituye la selección

layout:
  web:
    components:
      - {id: marcas, type: bar, view: marcas, category: marca}
      - {id: total, type: kpi, view: resumen, metric: ventas_netas, cross_filter: ignore}
      - {id: nota, type: text, text: "...", cross_filter: false}

dimensions:
  producto:
    label: Producto
    sql: products.name
    key: products.product_code   # filtra por el código, muestra el nombre
```

- `cross_filter: false` deja ese componente inerte.
- `cross_filter: ignore` lo mantiene fuera del cross-filter: sigue mostrando el total de la compañía.
- Una dimensión es filtrable aunque no esté en `filters:`; esa lista solo decide qué ofrece la hoja.
- La tarjeta de origen es por dimensión: sigue al último clic en esa dimensión. Al recargar o abrir un
  enlace compartido no hay tarjeta de origen, así que todas se filtran y los chips muestran el estado.
- Un id que no es una dimensión del reporte se rechaza con 422.

## Ver los datos como tabla (feature 064)

Cada tarjeta de datos ofrece **Ver como tabla**: las filas que ya dibuja, con búsqueda, orden, contador
de filas, **Copiar** y **Descargar CSV**. El diálogo se comparte con `?tabla=<id del componente>` y
también se abre desde el icono de tabla junto a **Ampliar**, con doble clic en la tarjeta o con `T`
sobre una tarjeta enfocada. Un ranking o una tabla truncados ofrecen **Ver todas las filas** (hasta
1.000, 50 por página).

```yaml
interactions:
  data_table: true            # por defecto; false oculta los accesos en todo el reporte

layout:
  web:
    components:
      - {id: marcas, type: bar, view: marcas, category: marca}
      - {id: interno, type: table, view: detalle, data_table: false}
```

- `data_table: false` oculta el elemento del menú, el icono, el doble clic y `T` en ese componente.
- Los enlaces compartidos conservan la tabla; Copiar y CSV se ocultan cuando el reporte desactiva la
  exportación.

## Una segunda métrica en la misma tarjeta (feature 065)

Una vista `ranking` dibuja una métrica por defecto. `metric:` sigue siendo válido y sigue nombrando
la métrica principal — la que ordena las filas y la única geometría que dibuja la tarjeta. La vista
también acepta `metrics: [<principal>, <secundaria>]` (como máximo dos). `secondary: <id de métrica>`
es esa misma segunda métrica para una vista escrita con `metric:`. Un `secondary` igual a la
principal se rechaza.

```yaml
views:
  - {id: ranking, type: ranking, dimension: symbol, metrics: [market_cap, volume_24h], limit: 10}
layout:
  web:
    components:
      - {id: cartera, type: donut, view: ranking, category: symbol, value: market_cap, secondary: volume_24h}
```

Un componente `pie`, `donut`, `bar` o `asset` — y un bloque `chart` o `table` del PDF — acepta el
mismo `secondary: <id de métrica>`. La tarjeta sigue dibujando la métrica principal; la secundaria es
un acompañante de texto en la leyenda, el chip de valor, «Ver como tabla» y la leyenda del PDF,
escrito como `<valor principal> (<participación> %) · <valor secundario> (<participación> %)`. El
payload lleva las dos métricas y las dos participaciones por fila (`secondary_value`,
`secondary_share`), más `total` por métrica — y `previous_total` cuando corre una comparación. El
`total` es la selección filtrada, así que un `limit` o un cross-filter cambian las filas, nunca el
denominador.

## Columnas de participación en una tabla (feature 065)

Un componente `table` o un bloque de tabla del PDF acepta `shares: true`: una columna `%` sigue a
cada métrica aditiva (`sql`), su cabecera ordena al pulsarla y la fila de totales imprime 100 %. Una
métrica `formula` no lleva columna de participación. Cada cabecera ordena ascendente, descendente y
luego el orden declarado; `sort:` solo fija el inicial.

```yaml
views:
  - {id: detalle, type: table, dimensions: [symbol], metrics: [market_cap, volume_24h]}
layout:
  web:
    components:
      - {id: detalle, type: table, view: detalle, shares: true, totals: true}
```

## Participaciones y totales en toda tabla (feature 067)

**Ver como tabla** muestra, para una vista `ranking` o `table` dibujada por cualquier componente
(donut, pie, bar, ranking, tabla, asset), la columna o columnas de dimensión, luego **cada métrica
aditiva de la vista** con su columna de valor seguida de su columna de participación (`% Unidades`,
`% Ventas netas`), y después `Anterior` y `Variación` de la métrica principal del componente cuando
corre una comparación. Cada participación divide por el `total` de la vista — la selección filtrada,
el mismo denominador que usa el gráfico — nunca por las filas listadas. La **fila de totales** está
siempre, fija al pie: `Total`, el total general de cada métrica aditiva y `100 %` en cada columna de
participación. Una métrica `formula` no lleva columna de participación y su celda de totales muestra
el total recalculado sobre los totales (o `—` cuando no se puede derivar).

El diálogo no hereda el `limit` del gráfico (feature 067): pide al motor el resultado **completo** de la
vista para el período y los filtros, muestra el contador como el tamaño de la selección («307 filas») y
lo pagina de 50 en 50. Sigue la **selección activa** —el período, la hoja Filtros y cada cross-filter,
incluidos varios valores de una dimensión y filtros en varias dimensiones—, así que con
`marca = REVEEX` una tabla de productos lista solo productos REVEEX y sus totales son los de la
selección filtrada. La cabecera del diálogo muestra los chips de los filtros activos, y pulsar una
fila suma (o quita) ese valor al cross-filter y refresca la tabla en el sitio. Como su gráfico, la
tabla de la tarjeta cuya dimensión se pulsó conserva todos los valores de esa dimensión, con los
seleccionados marcados. Cada columna ordena (también las de participación) y la búsqueda corre en el
servidor, así que una fila de la página 6 se encuentra igual que una de la 1; Copiar y el CSV exportan
todas las filas y la fila de totales, nunca solo la página visible. El gráfico puede conservar un
`limit` pequeño: la tabla no necesita YAML para estar completa. Las tablas de KPI y de tendencia
mantienen el comportamiento de la 064; una tendencia añade fila de totales para una métrica aditiva.

La leyenda de un pie o donut muestra solo lo que dibuja el anillo (feature 067): las categorías con
valor negativo o cero no se dibujan y **no se listan** — ni filas por categoría ni fila resumen.
Quedan en «Ver como tabla» (ábrela ordenada ascendente para verlas) y en los totales. Como los
porcentajes y «Otros» siguen dividiendo por el total general, las porciones más «Otros» pueden sumar
algo más de 100 %; solo en ese caso la leyenda de la tarjeta dice `Incluye devoluciones netas por
−1.234,56 USD; ver la tabla`, y la frase se puede pulsar para abrir la tabla. La leyenda es por tanto
como máximo `top_n + 1` líneas, y un nombre largo envuelve a dos líneas y luego elide.

`negatives: hide | list` (clave de un componente `pie`/`donut`, por defecto `hide`) conserva el
detalle si el autor lo quiere: `list` muestra hasta cinco categorías negativas y `y N más`.

Las columnas de participación del diálogo vienen activadas y no necesitan YAML. Para apagarlas en
todo el reporte:

```yaml
interactions:
  data_table_shares: false    # por defecto true; la fila de totales se mantiene
```

- `data_table_shares: false` quita todas las columnas de participación de los diálogos; la fila de
  totales permanece.
- Un componente `table` conserva su `shares: true` (feature 065) para la tarjeta; `shares: false` en
  un componente table también apaga las columnas del diálogo de esa tarjeta.
- Copiar y CSV llevan las columnas de participación y la fila de totales. En el CSV una participación
  es una fracción bajo `pct_<métrica>` (`pct_unidades` = `0,073`), para que una hoja de cálculo pueda
  promediarla.
- Los diálogos de cifras (KPI) no cambian; el de una tendencia no lleva participación pero imprime
  una fila de totales para una métrica aditiva.
```yaml
layout:
  web:
    components:
      - {id: cartera, type: donut, view: ranking, category: symbol, value: market_cap,
         top_n: 10, negatives: hide}
```

## Comparar una tabla con el período anterior (feature 072)

Cuando la comparación del reporte es distinta de `none`, toda tabla muestra el período de
comparación: el diálogo **Ver como tabla** de cualquier tarjeta y cada componente `table`. Los
gráficos conservan su geometría. Por cada métrica la tabla muestra, en este orden, el valor del
período, el valor de la comparación (cabecera con su mes o rango, p. ej. `Unidades (oct 2026)`) la
diferencia `Δ` y la variación `Δ %`; las columnas de participación de la feature 067 se mantienen y
se calculan solo con el período actual. La variación es verde cuando va en el sentido bueno y roja
cuando no (`better: lower` se respeta), siempre con una flecha; una métrica sin valor anterior dice
**Nuevo** y ambas en cero dicen `—`.

Las filas son la **unión completa** de ambos períodos: un producto vendido solo antes del período
aparece con el valor actual `0` y `−100 %`. Todos los filtros, parámetros y cross-filtros activos se
aplican igual a los dos períodos; la comparación solo desplaza las fechas. Hay totales del período,
de la comparación y `Δ`, y la variación de los totales se calcula con los totales, nunca sumando
porcentajes de filas; una métrica no aditiva (`formula`, un conteo distinto) se recalcula sobre toda
la selección en cada período. Toda columna nueva ordena, el límite se aplica después de la unión y
la leyenda dice `Mostrando N de M filas` cuando recorta.

Un interruptor en la cabecera de la tabla, **Comparar con período anterior** / **Comparar con año
anterior**, viene encendido por defecto, se oculta cuando el reporte no compara y se recuerda por
usuario y reporte. Una vista puede apagarlo:

```yaml
views:
  - {id: detalle, type: table, dimensions: [producto], metrics: [unidades, monto], compare: false}
```

Por debajo de 640 px la primera columna queda fija, un control segmentado elige una métrica, la
tabla muestra el período, la comparación y `Δ %` de esa métrica, y `Δ` más las participaciones se
abren con un toque en la fila. El CSV lleva las columnas de comparación con el período en la
cabecera; la tabla del PDF conserva período, comparación y `Δ %` (y `Δ` si el ancho lo permite).

## Comparar con otro periodo (feature 065)

`compare.allowed` y `compare.default` aceptan `none`, `previous_period`, `previous_year`,
`same_period_previous_year` y `custom`. `same_period_previous_year` es la redacción explícita de
`previous_year` — el camino del motor es el mismo — y Parámetros la etiqueta «Mismo trimestre del
año anterior» o «Mismo mes del año anterior» cuando el periodo es un trimestre o un mes.

`custom` añade **Comparar con → Rango personalizado**: el lector elige dos fechas y la URL lleva
`compare_from` y `compare_to`. Las cifras, los rankings y las tablas muestran `Anterior` de ese
rango; cuando no tiene datos, la cifra dice «Sin datos en el período de comparación» en lugar de una
variación.

```yaml
periods: {default: qtd, allowed: [qtd, mtd, ytd]}
compare:
  default: same_period_previous_year
  allowed: [previous_period, same_period_previous_year, custom]
```

## Tamaño de texto del tablero (feature 065)

La escala de texto del tablero son tres pasos con nombre, nunca un tamaño libre: `normal` (la escala
que el producto tenía antes de esta funcionalidad), `grande` (la de por defecto) y `muy_grande` (un
paso por encima). Un reporte fija el suyo con `appearance.text_size`; el esquema valida el enum.

```yaml
appearance:
  text_size: grande        # normal | grande | muy_grande
```

La instalación fija el valor por defecto en **Administración → Apariencia**, «Tamaño de texto de los
tableros»; el `appearance.text_size` de un reporte lo sustituye, y el lector puede sustituir ambos
en **Parámetros → «Tamaño de texto»** (Predeterminado / Normal / Grande / Muy grande). La elección
del lector se guarda en su cuenta para todos los tableros, sobrevive entre sesiones y
«Predeterminado» vuelve al paso del reporte — o al de la instalación cuando el reporte no declara
ninguno. No es un parámetro de la URL: un enlace compartido, un widget y el PDF se resuelven sin el
lector, así que conservan el paso que definen el reporte y la instalación.

## 6. Validar

```bash
bizview validate --write-lock
```

El mismo validador que ejecuta el servidor, sobre los mismos JSON Schemas de
`cli/bizview_cli/schemas/`: por eso un proyecto que valida aquí se aplica allí. Estas son las nueve
comprobaciones que nombra el `PROMPT.md` del paquete, en el mismo orden:

- el YAML contra su esquema, y las carpetas contra el formato;
- que cada artefacto tenga una spec aprobada en su propio proyecto;
- que cada `spec:` apunte a una carpeta que existe, y que toda referencia resuelva;
- que el SQL sea una única instrucción de solo lectura, y que cada columna que un reporte usa esté
  declarada por el conjunto de datos que lee;
- identificadores únicos en todo el espacio de trabajo, números de spec, carpetas de imágenes y sus
  claves;
- que los conjuntos de `images:` existan, no estén vacíos y no sean solo SVG cuando un bloque del
  PDF los dibuja;
- que ningún conjunto de datos lleve una columna marcada como dato personal sin que la spec de la
  integración la enumere bajo `**Datos personales**:` (la misma puerta que aplica el servidor antes
  de aplicar un proyecto);
- que cada reporte declare al menos un filtro: un **aviso** aquí, porque un reporte que ya está
  corriendo sigue validando, pero el servidor no aplicará un proyecto cuyo reporte no ofrezca
  ninguno;
- que se cumplan los dos presupuestos de importación: artefactos (400 archivos, 2 MB cada uno,
  20 MB) e imágenes (2 000 archivos, 300 KB cada una, 25 MB), contados por separado para que un
  juego de logos nunca gaste lo que las specs necesitan.

`--write-lock` escribe `bizview.lock` con un hash por archivo, así que una aplicación puede probar
que nada cambió después de la validación. Un fallo se escribe en `problems.json`:

```json
[{"file": "projects/panorama/reports/panorama-cripto/report.yaml",
  "path": "/metrics/market_cap/sql",
  "code": "unknown_column",
  "message": "assets.market_cap no existe en el dataset assets",
  "fix": "usa una de: price, volume_24h"}]
```

`--live` ejecuta además cada consulta contra la fuente (solo estructura y conteos) cuando la
instalación deja que la CLI llegue a ella. La puerta propia del servidor, **Volver a comprobar**, es
la misma comprobación: una consulta o petición que no la ha pasado desde su último cambio impide
aplicar el proyecto.

## 7. Importar y aplicar

**Proyectos → Importar** toma el zip de la carpeta del proyecto. Mapea lo que encuentra, informa las
colisiones, valida otra vez y muestra el árbol antes de que se aplique nada. **Aplicar** crea una
versión compuesta con los demás proyectos aplicados y arranca el horario. Nada corre antes de eso.

Los detalles, incluidas las equivalencias de la CLI y las reglas de colisión: [IMPORT.md](IMPORT.md).

## 8. Un ejemplo resuelto

Las piezas de abajo son el proyecto `coinmarketcap`: una integración con cuatro conjuntos de datos
unidos por `snapshot_at`, y un reporte que muestra una fila de cifras, una tendencia, un ranking y
una tabla.

`specs/001-mercado-cripto/spec.md`

```md
# Mercado cripto

**Tipo**: integracion
**Status**: Approved
**Fuente**: CoinMarketCap
**Tablas**: assets, global_metrics, fear_greed, altcoin_season
```

`integrations/mercado-cripto/queries/assets.sql`

```sql
SELECT captured_at AS snapshot_at, symbol, price_usd AS price,
       market_cap_usd AS market_cap, volume_24h_usd AS volume_24h
FROM public.crypto_assets
```

`integrations/mercado-cripto/integration.yaml` — el conjunto de datos del §5 con cuatro entradas:
`assets`, `global_metrics`, `fear_greed`, `altcoin_season`, cada una con su `primary_key`, sus
`columns` y su `extract.query`.

`reports/panorama-cripto/report.yaml`

```yaml
id: panorama-cripto
spec: specs/002-panorama-cripto
title: Panorama cripto
description: Mercado de criptomonedas en la última captura
uses:
  assets: mercado-cripto.assets
  global_metrics: mercado-cripto.global_metrics
  fear_greed: mercado-cripto.fear_greed
  altseason: mercado-cripto.altcoin_season
joins:
  - {left: assets.snapshot_at, right: global_metrics.snapshot_at, type: left}
  - {left: global_metrics.snapshot_at, right: fear_greed.snapshot_at, type: left}
  - {left: fear_greed.snapshot_at, right: altseason.snapshot_at, type: left}
date: assets.snapshot_at
metrics:
  market_cap: {label: Capitalización, format: currency, sql: sum(assets.market_cap)}
  dominance: {label: Dominio de la cartera, format: percent,
              formula: market_cap / total_market_cap * 100}
  altseason_index: {label: Índice altseason, format: integer, sql: max(altseason.value)}
dimensions:
  symbol: {label: Moneda, sql: assets.symbol}
periods: {default: last_7_days, allowed: [last_7_days, last_30_days, mtd, ytd]}
views:
  - {id: kpis, type: kpis, metrics: [market_cap, dominance, altseason_index]}
  - {id: tendencia, type: trend, dimensions: [snapshot_at], metrics: [market_cap]}
  - {id: ranking, type: ranking, dimensions: [symbol], metrics: [market_cap], limit: 10}
  - {id: tabla, type: table, dimensions: [symbol], metrics: [market_cap, volume], limit: 50}
```

Luego:

```bash
bizview validate --write-lock     # problems.json vacío
```

y **Proyectos → Importar** con el zip, **Aplicar**, **Compartir**.

La propia suite de pruebas del producto mantiene este proyecto como fixture
(`backend/tests/fixtures/projects/coinmarketcap/`), así que el ejemplo no es ilustrativo: se
renderiza en cada ejecución.
