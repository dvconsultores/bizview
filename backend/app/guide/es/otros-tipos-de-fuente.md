# MySQL, SQL Server, SQLite, BigQuery y Google Sheets

## Para qué sirve

Además de PostgreSQL, un REST y un SOAP, BizView lee cinco tipos más de fuente. Todos se registran
igual —**Nueva fuente**, **Probar conexión**, **Guardar**— y todos son de solo lectura: la fuente es
del sistema que la usa, BizView nunca escribe en ella.

## Quién puede usarlo

Solo el **Superusuario**.

## Cómo se hace

1. Abre [Abrir Fuentes de datos](app:/admin/fuentes) y pulsa **Nueva fuente**.
2. Elige el tipo y escribe el **Nombre**.
3. Completa la conexión y pulsa **Probar conexión**: verás **Conexión correcta** o el motivo del
   error. Si la cuenta puede escribir, la tarjeta lo avisa con un aviso.
4. Pulsa **Guardar** y después mira la pestaña **Estructura**.

## Opciones


| Tipo | Credencial de solo lectura | Nota |
|---|---|---|
| MySQL / MariaDB | un usuario con `GRANT SELECT` | el puerto es 3306 |
| SQL Server | un inicio de sesión con `db_datareader` | el puerto es 1433; no admite Azure AD |
| SQLite | ninguno: es un archivo | solo aparecen los archivos de la carpeta de la instalación |
| Google BigQuery | una cuenta de servicio con BigQuery Data Viewer y Job User | se le pega el JSON; hay un tope de bytes por consulta |
| Google Sheets | una cuenta de servicio, con la hoja compartida con su correo | cada pestaña es una tabla |



- Conexiones simultáneas: cuántas conexiones puede abrir BizView a la vez en esa fuente.
- **Estructura**: muestra las tablas, las columnas y sus tipos; se guarda en un paquete que la IA
  de fuera lee para escribir la integración.
- En Sheets, cada pestaña es una tabla y la primera fila son los encabezados.

- En BigQuery, la consulta se ejecuta primero en seco: si leería más bytes que el tope, no se
  ejecuta y el run dice cuánto habría leído.

### Hojas con varias filas de encabezado

Si la hoja tiene títulos, subtítulos o celdas combinadas antes de la fila de nombres, cambia
**Fila de encabezados** en la conexión y vuelve a mirar **Estructura** antes de generar. El escaneo
lee solo la fila de encabezados y las **Filas para inferir tipos** de cada pestaña, respeta
**Peticiones simultáneas** y aplica **Tiempo máximo** a cada pestaña: una pestaña lenta o rota se
lista con su error y no detiene las demás.

Los encabezados vacíos o repetidos no son un error: se nombran `columna_1`, `nombre` y `nombre_2`,
y la pestaña muestra la nota «Encabezados vacíos o repetidos en la fila N» para que corrijas la
hoja. Las pestañas vacías se listan como vacías y no se envían a la IA. Una columna con importes
escritos como texto («$470,75», «Bs.S5.000,00») se marca `text` con la pista `parece_monto`; los
valores de las celdas nunca salen de la instalación.


### Google Sheets: la petición y las celdas

En una fuente de Google Sheets no hay SQL: cada pestaña es una tabla y cada dataset declara una
petición con la pestaña (y, si la hoja tiene títulos arriba, la fila de encabezados):

```yaml
worksheet: Movimientos
header_row: 1
```

Las celdas llegan **como el texto que se ve en la hoja**, no como número ni fecha. Declara en
`transform.input` cada columna como `text` y convierte en la transformación. Este ejemplo lee una
fecha `dd/mm/aaaa` y un monto con coma decimal (`$1.234,56`):

```yaml
transform:
  input:
    fecha: {type: text, nullable: true}
    monto: {type: text, nullable: true}
  sql: |
    SELECT
      CAST(strptime(fecha, '%d/%m/%Y') AS DATE) AS fecha,
      TRY_CAST(replace(replace(replace(monto, '$', ''), '.', ''), ',', '.') AS DECIMAL(18, 2)) AS monto
    FROM input
```

El nombre de cada columna de `transform.input` tiene que coincidir con el encabezado de la pestaña.
Si falta, la comprobación y la ejecución fallan diciendo la pestaña y la columna; no hay una
asignación por posición. Un dataset con `incremental.mode: full` puede usar `CURRENT_DATE` para
fechar la foto del día de la ejecución; una carga por ventana no.

## Problemas frecuentes

- **No disponible en esta instalación**: falta el controlador de ese tipo o la carpeta de archivos.
  Lo resuelve quien administra el servidor.
- **La fuente no admite más conexiones ahora**: el origen está lleno; la carga queda en ámbar y se
  reintenta. Baja las conexiones simultáneas de la fuente o mueve la hora de la carga.
- Comparte la hoja con este correo: el mensaje trae la dirección exacta de la cuenta de
  servicio; comparte la hoja con permiso de lectura.
