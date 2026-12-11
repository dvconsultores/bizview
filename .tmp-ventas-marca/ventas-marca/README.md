# Ventas por marca

Proyecto BI de Bizview. Para trabajarlo con un agente de código, una sola vez en esta carpeta:

```sh
specify init --here --force --integration claude --script sh --non-interactive \
  --ignore-agent-tools
specify preset add --dev .bizview/preset
specify extension add .bizview/extension --dev
```

Dentro de un espacio de trabajo v2 la carpeta va en `projects/<slug>/`; valida desde la raíz con
`bizview validate --write-lock`. Para volver a subirlo: Proyectos → Importar proyecto.
