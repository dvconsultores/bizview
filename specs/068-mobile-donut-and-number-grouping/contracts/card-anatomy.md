# Contract — card anatomy and the no-overlap gate

**Feature**: 068 · **Consumers**: `frontend/src/components/report/**`, `frontend/tests/e2e/**`

## DOM contract

Every dashboard card wrapper exposes `data-card` (empty value). Its structural regions expose
`data-part`:

```html
<div data-card="" data-layout-id="marca_monto" data-layout-type="donut">
  <div data-part="header">… title …</div>
  <figure data-part="figure">
    <svg … />                       <!-- the ring -->
    <ul data-part="legend">…</ul>   <!-- below the ring below 640 px -->
    <figcaption data-part="caption">…</figcaption>
  </figure>
</div>
```

Rules:

1. A part belongs to exactly one `[data-card]` ancestor.
2. The four part names are `header`, `figure`, `legend`, `caption`. A card without a caption has no
   `data-part="caption"` node.
3. DOM order and visual order agree: header, figure/legend, caption.
4. The action rail (table, menu, maximize) is a cell control, not a card part; the card header
   reserves its width below 640 px.

## Geometry contract

For every `[data-card]` on the page, at 360, 393, 414, 768, 1280 and 1920 CSS px, in light and dark
themes and with a cross-filter applied:

- Every pair of parts of that card has an empty intersection (1 px tolerance).
- Every part's box is contained by its card's box (1 px tolerance).
- At 360/393/414 px, the donut ring width is ≤ the card content width and the ring top is ≥ the
  header bottom.
- At 360/393/414 px, legend rows are ≥ 32 px high and the caption top is ≥ the legend bottom.

The helper is `frontend/tests/e2e/support/card-overlap.ts`:

```ts
export async function cardOverlapViolations(page: Page): Promise<string[]>
export async function expectNoCardOverlap(page: Page): Promise<void>
```

It never reads `window.innerWidth` for sizing; viewport selection is the test's
`page.setViewportSize`.

## CI contract

A required job named `mobile-overlap` runs the fixture spec on Chromium. It fails when the helper
reports any violation. The check is part of the build, not an optional report.
