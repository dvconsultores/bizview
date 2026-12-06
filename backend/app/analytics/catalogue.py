"""The names-only catalogue sent to the analytics model (feature 076).

No figures, rows, dimension values, users or credentials: the model only chooses among the names
the report already offers.
"""
from __future__ import annotations

from app.engine import periods as engine_periods


def _words(*values: object) -> str:
    return " ".join(str(value or "") for value in values).lower()


def metric_aliases(metric_id: str, spec: dict) -> list[str]:
    """Everyday words that name a metric the report already defines.

    The model and the deterministic parser only receive names; these aliases are names too. They
    let "total amount" reach a currency metric and "units" reach the unit metric without guessing
    from figures.
    """
    spec = spec or {}
    text = _words(metric_id, spec.get("label"), spec.get("label_en"))
    out: set[str] = set()
    if (spec.get("format") == "currency"
            or any(word in text for word in ("venta", "sales", "revenue", "ingreso",
                                             "monto", "amount", "factur", "importe"))):
        out |= {"monto", "importe", "amount", "revenue", "facturacion", "facturación",
                "valor", "ingresos"}
    if any(word in text for word in ("unidad", "unit", "cantidad", "qty")):
        out |= {"unidades", "units", "cantidad", "cantidades", "qty"}
    if any(word in text for word in ("margen", "margin")):
        out |= {"margen", "margen neto", "margin"}
    if any(word in text for word in ("descuento", "discount")):
        out |= {"descuento", "descuentos", "discount"}
    return sorted(out)


def dimension_aliases(dimension_id: str, spec: dict) -> list[str]:
    spec = spec or {}
    text = _words(dimension_id, spec.get("label"), spec.get("label_en"))
    out: set[str] = set()
    for needle, aliases in (
        ("cliente", ("cliente", "clientes", "customer", "customers", "comprador")),
        ("vendedor", ("vendedor", "vendedores", "seller", "sellers", "vendedora")),
        ("producto", ("producto", "productos", "product", "products", "articulo",
                      "artículo", "item")),
        ("marca", ("marca", "marcas", "brand", "brands")),
        ("empresa", ("empresa", "empresas", "company", "companies", "proveedor")),
        ("unidad", ("unidad", "unidades", "unit", "units")),
    ):
        if needle in text:
            out.update(aliases)
    return sorted(out)


def build(definition: dict, *, locale: str, today: str, timezone: str,
          selection: dict | None = None, version: str | None = None) -> dict:
    metrics = []
    for metric_id, spec in (definition.get("metrics") or {}).items():
        spec = spec or {}
        metrics.append({"id": metric_id, "label": spec.get("label") or metric_id,
                        "label_en": spec.get("label_en") or "",
                        "format": spec.get("format") or "number",
                        "unit": spec.get("unit") or "",
                        "better": spec.get("better") or "higher",
                        "aliases": metric_aliases(metric_id, spec)})
    filterable = definition.get("filters") or []
    dimensions = []
    for dimension_id, spec in (definition.get("dimensions") or {}).items():
        spec = spec or {}
        dimensions.append({"id": dimension_id, "label": spec.get("label") or dimension_id,
                           "label_en": spec.get("label_en") or "",
                           "filterable": (dimension_id in filterable) if filterable else True,
                           "groupable": True,
                           "aliases": dimension_aliases(dimension_id, spec)})
    return {
        "map_version": version or "",
        "report": {"id": definition.get("id"), "title": definition.get("title"),
                   "title_en": definition.get("title_en") or "",
                   "currency": definition.get("currency") or "USD"},
        "metrics": metrics,
        "dimensions": dimensions,
        "filter_dimensions": ([item["id"] for item in dimensions if item["filterable"]]),
        "capabilities": ["total", "average", "ranking", "comparison", "trend",
                         "summary", "recommendation"],
        "default_period": (definition.get("periods") or {}).get("default") or "mtd",
        "default_compare": (definition.get("compare") or {}).get("default") or "previous_period",
        "periods": (definition.get("periods") or {}).get("allowed") or list(engine_periods.PRESETS),
        "comparisons": ((definition.get("compare") or {}).get("allowed")
                        or list(engine_periods.COMPARISONS)),
        "selection": selection or {},
        "today": today,
        "timezone": timezone,
        "locale": locale,
    }
