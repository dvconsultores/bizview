# Ver los datos de un gráfico

## Para qué sirve

Leer las cifras exactas que hay detrás de una tarjeta —una barra, una porción, una tendencia o un
indicador— sin pasar el ratón marca por marca ni descargar el CSV.

## Quién puede usarlo

Cualquier persona que pueda ver el reporte. La tabla muestra los mismos datos que ya dibuja la
tarjeta; no abre permisos nuevos.

## Cómo se hace

1. Abre un reporte y busca la tarjeta que te interesa.
2. Pulsa **Ver como tabla** en el menú **⋯** o el icono de tabla junto a **Ampliar**. También puedes
   hacer doble clic en la tarjeta o pulsar `T` con la tarjeta enfocada.
3. La tabla muestra las filas que dibuja el gráfico, con sus mismas etiquetas y formatos.
4. La tabla muestra, por cada métrica sumable de la vista, su valor y su **participación** (`% Unidades`,
   `% Ventas netas`), calculada sobre el total del período filtrado — el mismo que usa el gráfico — y
   no sobre las filas que se ven. Cuando hay comparación, aparecen también `Anterior` y `Variación`.
5. La tabla trae todas las filas de la vista para el período y los filtros, no solo las que dibuja
   el gráfico: el contador dice cuántas son («307 filas») y se pasa de página de 50 en 50. Buscar y
   ordenar recorren todas las filas, también las de otras páginas.
6. Al pie hay una fila fija con **Total**: el total general de cada métrica y `100 %` en cada
   participación.
7. Busca un valor, pulsa una cabecera para ordenar (también las de participación), **Copiar** para
   llevarte la tabla o **Descargar CSV** para guardarla. Con una búsqueda activa aparece
   **Subtotal de la búsqueda** sobre el total, y las participaciones del CSV salen como números
   (`0,073`) en columnas `pct_…`; Copiar y el CSV llevan todas las filas, no solo la página.
8. Con la tarjeta ampliada, el selector **Gráfico | Tabla** cambia entre el dibujo y los datos.

Con una comparación activa, la tabla muestra también el **período anterior** en cada métrica: la
cabecera dice con qué se compara (`Unidades (oct 2026)`), la diferencia `Δ` y la variación `Δ %`, y
las filas son la unión de ambos períodos — un producto vendido solo en octubre aparece con `0` y
`−100 %`. Un interruptor en la cabecera, **Comparar con período anterior** / **año anterior**, lo
apaga y se recuerda para tu usuario. En el teléfono se elige una métrica y `Δ` más las
participaciones se abren con un toque en la fila.

## Opciones

- `?tabla=<id de la tarjeta>` abre la tabla directamente y se puede compartir.
- La tabla no depende del `limit` que el autor puso al gráfico: siempre pide el resultado completo,
  en páginas de 50 filas.
- La tabla sigue los filtros activos (Filtros, período y clics en otras tarjetas): la cabecera muestra
  sus chips y las filas y los totales son los de esa selección. Pulsar una fila filtra el tablero como
  pulsar una marca, y la tabla se actualiza sin cerrarse; la tarjeta donde pulsaste conserva todos sus
  valores con los elegidos marcados.
- Pulsar una fila de un ranking o de una tabla filtra el tablero igual que pulsar la marca.
- Un reporte o una tarjeta pueden ocultar estos accesos; si no ves el icono, el autor lo configuró
  así.
- El reporte puede apagar las columnas de participación (el total sigue apareciendo) con
  `interactions.data_table_shares: false`; lo decide el autor, no se cambia desde la pantalla.
- Una métrica calculada (por ejemplo, el ticket promedio) no lleva participación: su total se
  recalcula con la fórmula sobre los totales, o muestra `—` si no se puede derivar.

## Problemas frecuentes

- No aparece el icono de tabla: la tarjeta no tiene datos o el autor desactivó **Ver como tabla**.
- En un pie o donut, las categorías negativas (devoluciones) no se dibujan ni se listan. La leyenda
  de la tarjeta avisa `Incluye devoluciones netas por …; ver la tabla`: púlsala para abrir la tabla
  ordenada de menor a mayor y verlas primero. Si el autor puso `negatives: list`, se listan hasta
  cinco y «y N más».
- El total y las participaciones siempre son del período completo, aunque estés en la página 2.
- Una columna de participación falta: la métrica es calculada (no sumable) o el autor apagó las
  participaciones del reporte.
- El botón Copiar no responde: el navegador puede bloquear el portapapeles; el CSV sigue disponible.

## Relacionados

- Filtrar haciendo clic
- Ver un reporte
