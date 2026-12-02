# Logo de la empresa

## Para qué sirve

Pone el logo de tu empresa en toda la instalación: el menú lateral, la barra de arriba en el
teléfono, el ingreso, los tableros compartidos, el PDF, los correos y la pestaña del navegador. Es
un ajuste de la instalación: una sola imagen para todos, sin reiniciar ni tocar el servidor.

## Quién puede usarlo

Solo el **Superusuario**.

## Cómo se hace

1. Abre [Abrir Apariencia](app:/admin/apariencia).
2. En **Logo de la empresa**, pulsa **Subir logo** y elige el archivo. Verás la vista previa en
   **Fondo claro** y en **Fondo oscuro** antes de nada más.
3. Si tu logo se pierde sobre fondo oscuro, sube una segunda imagen con **Subir versión para tema
   oscuro**; si no la subes, la misma imagen aparece sobre un fondo neutro.
4. Elige el **Texto junto al logo**: **Nombre de la organización**, **Nombre del producto** o
   **Solo logo**.
5. **Quitar** vuelve al logo definido en el servidor (`LOGO_URL`) o al recuadro del producto.

## Opciones

- **Subir logo**: PNG, WebP, JPEG o SVG, hasta 512 KB. Las imágenes deben medir al menos
  128 × 128 px; lo ideal es un cuadrado o hasta 4:1 de ancho.
- **Subir versión para tema oscuro**: opcional. Se usa solo en las superficies oscuras.
- **Solo logo**: para marcas que ya llevan el nombre escrito; no se dibuja texto al lado.
- **Quitar**: el logo subido se va y vuelve el que defina el servidor o el recuadro del producto.
- El logo de la instalación nunca quita el aviso del producto ni el enlace al código fuente.
- El servidor reescala y vuelve a codificar la imagen: lo que se guarda no es el archivo original,
  y el navegador recibe una dirección nueva cada vez que cambias el logo, así que el cambio se ve
  al instante.

## Problemas frecuentes

- «El archivo supera el máximo de 512 KB»: reduce la imagen o expórtala de nuevo.
- «Solo se aceptan PNG, WebP, JPEG o SVG»: el tipo se mira por el contenido, no por el nombre del
  archivo.
- «El SVG no se puede usar»: el archivo lleva un script, una referencia externa o un
  `foreignObject`; expórtalo sin ellos.
- «La imagen mide …; el mínimo es 128 × 128 px»: vuelve a exportarla con más resolución.
- «definido por el servidor»: la instalación tiene `LOGO_URL`; si subes un logo aquí, el subido gana.

## Relacionados

- Apariencia
- Escribir un tema
- Instalación y ajustes
