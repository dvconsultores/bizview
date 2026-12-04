import { expect, type Page } from "@playwright/test";

/**
 * Feature 068 — the regression net for the phone card layout.
 *
 * Four earlier mobile defects were marked done because the tests asserted class names; the owner's
 * evidence was geometric ("the ring is drawn on top of the title", "the caption overlaps the
 * legend"). This helper is the geometric oracle: it reads real bounding boxes from the layout
 * engine for every `[data-card]` and fails when two of its marked parts intersect or a part leaves
 * the card.
 *
 * A 1 px tolerance absorbs sub-pixel rounding, borders and the device scale factor.
 *
 * Convergence of 056/064: `actions` is a part too. The toolbar used to be an absolutely positioned
 * rail over the card corner while the header reserved its width with padding — a header box that
 * extends under the toolbar still intersects it, so the check is what keeps the toolbar in flow.
 */
const TOLERANCE = 1;
const PARTS = "header,figure,legend,caption,actions";

export async function cardOverlapViolations(page: Page): Promise<string[]> {
  return page.evaluate(({ tolerance, parts }) => {
    const wanted = new Set(parts.split(","));
    const violations: string[] = [];
    const cards = [...document.querySelectorAll<HTMLElement>("[data-card]")];

    const label = (card: HTMLElement, index: number): string => {
      const id = card.getAttribute("data-layout-id")
        ?? card.getAttribute("data-kpi-card")
        ?? card.getAttribute("data-view-id");
      return id ? `${index}:${id}` : `${index}:${card.getAttribute("data-layout-type") ?? "card"}`;
    };

    for (const [index, card] of cards.entries()) {
      const cardBox = card.getBoundingClientRect();
      if (cardBox.width <= 0 || cardBox.height <= 0) continue;
      const name = label(card, index);
      const found = [...card.querySelectorAll<HTMLElement>("[data-part]")]
        .filter((part) => wanted.has(part.dataset.part ?? ""))
        .filter((part) => {
          const box = part.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        });
      const boxes = found.map((part) => ({ part, box: part.getBoundingClientRect() }));

      for (let a = 0; a < boxes.length; a += 1) {
        for (let b = a + 1; b < boxes.length; b += 1) {
          const left = Math.max(boxes[a].box.left, boxes[b].box.left);
          const right = Math.min(boxes[a].box.right, boxes[b].box.right);
          const top = Math.max(boxes[a].box.top, boxes[b].box.top);
          const bottom = Math.min(boxes[a].box.bottom, boxes[b].box.bottom);
          if (right - left > tolerance && bottom - top > tolerance) {
            violations.push(
              `${name}: ${boxes[a].part.dataset.part} overlaps ${boxes[b].part.dataset.part}` +
              ` (${Math.round(right - left)}×${Math.round(bottom - top)} px)`,
            );
          }
        }
      }

      for (const { part, box } of boxes) {
        if (
          box.left < cardBox.left - tolerance ||
          box.right > cardBox.right + tolerance ||
          box.top < cardBox.top - tolerance ||
          box.bottom > cardBox.bottom + tolerance
        ) {
          violations.push(
            `${name}: ${part.dataset.part} leaves its card ` +
            `(part ${Math.round(box.left)},${Math.round(box.top)}–${Math.round(box.right)},${Math.round(box.bottom)}; ` +
            `card ${Math.round(cardBox.left)},${Math.round(cardBox.top)}–${Math.round(cardBox.right)},${Math.round(cardBox.bottom)})`,
          );
        }
      }
    }

    return violations;
  }, { tolerance: TOLERANCE, parts: PARTS });
}

export async function expectNoCardOverlap(page: Page): Promise<void> {
  const violations = await cardOverlapViolations(page);
  expect(violations, violations.join("\n")).toEqual([]);
}
