/** Where the user moved the widget, shared by every tab of the site. */
export const POSITION_KEY = 'ktw:position';

export interface Point {
  left: number;
  top: number;
}

export function loadPosition(): Point | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      const { left, top } = raw as Record<string, unknown>;
      if (typeof left === 'number' && typeof top === 'number' && Number.isFinite(left) && Number.isFinite(top)) {
        return { left, top };
      }
    }
  } catch {
    // unreadable or blocked storage: the widget stays where the page put it
  }
  return null;
}

export function savePosition(point: Point): void {
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify(point));
  } catch {
    // storage full or blocked: the move still applies to this page
  }
}

/** Keeps a box of the given size fully inside the window. */
export function clampToViewport(point: Point, width: number, height: number): Point {
  const maxLeft = Math.max(0, window.innerWidth - width);
  const maxTop = Math.max(0, window.innerHeight - height);
  return {
    left: Math.round(Math.min(Math.max(point.left, 0), maxLeft)),
    top: Math.round(Math.min(Math.max(point.top, 0), maxTop)),
  };
}
