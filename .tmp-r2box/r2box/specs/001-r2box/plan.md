# Plan: R2BOX · datos del box

**Spec**: [spec.md](./spec.md)

## What will be built

- Una integración que lee la pestaña Movimientos y deja el dataset movimientos.
- Un archivo de petición y la transformación que limpia fechas y montos.

## Constitution check

- Solo lectura sobre la fuente: la hoja nunca se escribe.
- Sin credenciales, hosts ni valores de filas en el proyecto.
- Datos personales declarados en la spec de la integración.
