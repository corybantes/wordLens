import { describe, expect, it } from 'vitest';
import { computePopupPosition } from '../../src/content/floatingPopup';
import { computeIconPosition } from '../../src/content/selectionIcon';

describe('Floating UI viewport positioning', () => {
  it('places floating popup below selected text when sufficient space exists', () => {
    const pos = computePopupPosition(
      { left: 300, right: 380, top: 100, bottom: 120, width: 80 },
      340,
      200,
      1200,
      800,
    );
    expect(pos.placement).toBe('below');
    expect(pos.top).toBe(130); // bottom (120) + gap (10)
    expect(pos.left).toBeGreaterThanOrEqual(12);
    expect(pos.left + 340).toBeLessThanOrEqual(1200 - 12);
  });

  it('flips floating popup above selected text when near bottom of viewport', () => {
    const pos = computePopupPosition(
      { left: 300, right: 380, top: 720, bottom: 740, width: 80 },
      340,
      200,
      1200,
      800,
    );
    expect(pos.placement).toBe('above');
    expect(pos.top).toBeLessThan(720);
    expect(pos.top).toBeGreaterThanOrEqual(12);
  });

  it('clamps floating popup horizontally within narrow viewports', () => {
    const nearLeft = computePopupPosition(
      { left: 5, right: 40, top: 100, bottom: 120, width: 35 },
      340,
      180,
      500,
      700,
    );
    expect(nearLeft.left).toBe(12);

    const nearRight = computePopupPosition(
      { left: 460, right: 495, top: 100, bottom: 120, width: 35 },
      340,
      180,
      500,
      700,
    );
    expect(nearRight.left + 340).toBeLessThanOrEqual(500 - 12);
  });

  it('keeps selection icon inside viewport bounds', () => {
    const topEdge = computeIconPosition({ left: 10, right: 60, top: 4, bottom: 20 }, 800, 600);
    expect(topEdge.top).toBeGreaterThanOrEqual(8);
    expect(topEdge.left).toBeGreaterThanOrEqual(8);

    const rightEdge = computeIconPosition(
      { left: 760, right: 798, top: 200, bottom: 220 },
      800,
      600,
    );
    expect(rightEdge.left + 30).toBeLessThanOrEqual(800 - 8);
  });
});
