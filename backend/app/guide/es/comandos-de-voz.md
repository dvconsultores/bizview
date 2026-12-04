# Comandos de voz

## Para qué sirve

Los **Comandos de voz** dejan pedir con la voz lo que ya se puede elegir a mano en un tablero: el
período, la comparación, los filtros, ampliar una tarjeta o abrir «Ver como tabla». Solo cambia la
vista; no crea ni cambia dashboards, no descarga, no envía correos y no responde preguntas libres.

## Quién puede usarlo

Un administrador debe habilitar los comandos en la instalación (Administración → IA) y darte permiso
en Administración → Usuarios. Sin ese permiso no hay micrófono. Puedes apagarlo cuando quieras en
Perfil. En teléfonos y tabletas el micrófono aparece siempre que tengas permiso; en escritorio solo
si el superusuario activa «Mostrar también en escritorio».

## Cómo se hace

Mantén el micrófono flotante pulsado y habla; al soltarlo se transcribe. También puedes tocar una vez
para empezar y otra para parar. La grabación se corta a los 20 segundos o tras 2 segundos de
silencio. Verás «Escuchando…», después «Transcribiendo…» y el texto reconocido durante unos segundos.
Lo que cambia se aplica a la URL del tablero igual que cuando usas **Filtros** o Parámetros: el
enlace se puede compartir, el PDF y el CSV lo respetan y el toast muestra un resumen con
**Deshacer**.

## Opciones

- Abrir un tablero: «abre ventas por marca» o «abre clientes por monto».
- Período: «hoy», «ayer», «esta semana», «este mes», «mes pasado», «diciembre», «del 1 al 15 de
  noviembre», «este año», «año pasado».
- Comparación: «comparado con el mes pasado», «versus el año anterior», «sin comparación».
- Filtros: «filtra por reveex y calbos», «solo el vendedor Jesús Castellano», «quita el filtro de
  marca», «limpia todo».
- Tarjetas: «amplía clientes por monto», «siguiente», «anterior», «cierra».
- Tabla: «muéstrame la tabla de productos».

Las respuestas habladas son opcionales y están apagadas por defecto: cuando las activas, se envía al
proveedor únicamente la frase de resumen que Bizview construye con las cifras que ya ves.

## Problemas frecuentes

Si el micrófono no aparece, revisa en este orden: que la instalación tenga la clave del proveedor y
los comandos activos; que un administrador te haya dado permiso; que no lo hayas apagado en Perfil;
que no hayas alcanzado tu límite del mes o el de la instalación; y, en escritorio, que el
superusuario haya activado la opción de escritorio. Si el navegador denegó el micrófono, actívalo en
sus permisos. Si el proveedor falla o tarda, verás «No entendido» y nada se aplica.

El audio y su transcripción se envían al proveedor de voz desde el backend; el navegador nunca habla
directamente con el proveedor. Si el intérprete no entiende la frase, se envía además un catálogo de
nombres (tableros, períodos, dimensiones y tarjetas), nunca valores del almacén, filas ni
identidades. El audio no se guarda; las transcripciones se conservan 30 días para revisar
reconocimientos y luego se borran.

## Relacionados

- [Ver un reporte](app:/ayuda?tema=ver-reporte)
- [Parámetros y filtros del reporte](app:/ayuda?tema=parametros-y-filtros-del-reporte)
- [Filtros y períodos](app:/ayuda?tema=filtros-y-periodos)
