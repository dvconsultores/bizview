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

Toca el micrófono flotante una vez y habla: al dejar de hablar, la grabación se envía sola tras
2 segundos de silencio, sin que tengas que tocar otra vez. También puedes mantenerlo pulsado y
soltarlo para enviar. La grabación se corta a los 20 segundos; si no hablas en 8 segundos, se
cancela. Verás «Escuchando…», después «Transcribiendo…» y el texto reconocido durante unos segundos.
Lo que cambia se aplica a la URL del tablero igual que cuando usas **Filtros** o Parámetros: el
enlace se puede compartir, el PDF y el CSV lo respetan y el toast muestra un resumen con
**Deshacer**.

## Opciones

- Abrir un tablero: «abre ventas por marca» o «abre clientes por monto».
- Período: «hoy», «ayer», «esta semana», «este mes», «mes pasado», «diciembre», «2026», «diciembre
  de 2026», «del 1 al 15 de noviembre», «este año», «año 2025», «último trimestre».
- Comparación: «comparado con el mes pasado», «diciembre comparado octubre», «diciembre frente a
  octubre», «diciembre en comparación con octubre», «versus el año anterior», «2026 contra 2025»,
  «sin comparación».
- Filtros: «filtra por biológicos forte», «filtra por reveex y calbos», «filtra por marca reveex y
  vendedor Jesús», «muestra únicamente el cliente Biológicos Forte», «aplica marca Reveex»,
  «quita el filtro de marca», «limpia todos los filtros». Puedes nombrar cualquier valor que
  aparezca en los filtros del tablero; si no nombras la dimensión, se busca en todas.
- Tarjetas: «amplía clientes por monto», «siguiente», «anterior», «cierra».
- Tabla: «muéstrame la tabla de productos».

Si pides algo que no es un control del tablero —cocina una receta, un chiste, el clima, un correo o
una descarga— responde «Eso no lo puedo hacer por voz» y no cambia nada. Una frase que mezcla una
orden del tablero con una petición prohibida se rechaza completa.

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
