// Multi-window anchor geometry registry for tours, beacons and "Show me".

import type { Rect } from './placement';

/** Geometry and visibility reported by a mounted anchor. */
export interface AnchorRect {
  anchorId: string;
  windowId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  named: boolean;
  label: string;
}

/** The anchor's rectangle in window coordinates. */
export function anchorBounds(anchor: AnchorRect): Rect {
  return { x: anchor.x, y: anchor.y, w: anchor.width, h: anchor.height };
}

/** Whether the anchor is visible and has positive area. */
export function isRenderable(anchor: AnchorRect): boolean {
  return (
    anchor.visible &&
    Number.isFinite(anchor.width) &&
    Number.isFinite(anchor.height) &&
    anchor.width > 0 &&
    anchor.height > 0
  );
}

/** Whether the anchor is renderable and carries a visible name. */
export function isVisibleNamed(anchor: AnchorRect): boolean {
  return isRenderable(anchor) && anchor.named && anchor.label.trim() !== '';
}

function sameAnchor(a: AnchorRect, b: AnchorRect): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.visible === b.visible &&
    a.named === b.named &&
    a.label === b.label
  );
}

const SEP = '\u0000';
const keyOf = (windowId: string, anchorId: string) => `${windowId}${SEP}${anchorId}`;

/** Tracks mounted anchors across one or more windows. */
export class AnchorRegistry {
  private entries = new Map<string, AnchorRect>();
  /** The refresh each anchor last answered. */
  private seen = new Map<string, number>();

  /** Registers or updates an anchor. Returns `false` when nothing changed. */
  register(rect: AnchorRect): boolean {
    const key = keyOf(rect.windowId, rect.anchorId);
    const previous = this.entries.get(key);
    if (previous && sameAnchor(previous, rect)) return false;
    this.entries.set(key, { ...rect });
    return true;
  }

  /** Notes that an anchor reported during refresh `serial`. */
  markSeen(windowId: string, anchorId: string, serial: number): void {
    this.seen.set(keyOf(windowId, anchorId), serial);
  }

  /** Removes the anchors of `windowId` that did not answer refresh `serial`. */
  dropUnseen(windowId: string, serial: number): boolean {
    let dropped = false;
    for (const [key, rect] of this.entries) {
      if (rect.windowId === windowId && this.seen.get(key) !== serial) {
        this.entries.delete(key);
        this.seen.delete(key);
        dropped = true;
      }
    }
    return dropped;
  }

  /** Removes an anchor from one window. */
  unmount(windowId: string, anchorId: string): AnchorRect | undefined {
    const key = keyOf(windowId, anchorId);
    const rect = this.entries.get(key);
    this.entries.delete(key);
    this.seen.delete(key);
    return rect;
  }

  /** Removes every anchor of `windowId`, for example when it closes. */
  clearWindow(windowId: string): void {
    for (const [key, rect] of this.entries) {
      if (rect.windowId === windowId) {
        this.entries.delete(key);
        this.seen.delete(key);
      }
    }
  }

  get(windowId: string, anchorId: string): AnchorRect | undefined {
    return this.entries.get(keyOf(windowId, anchorId));
  }

  /** Looks up `anchorId` in any window, preferring one that can be seen. */
  findAny(anchorId: string): AnchorRect | undefined {
    let fallback: AnchorRect | undefined;
    for (const rect of this.all()) {
      if (rect.anchorId !== anchorId) continue;
      if (isRenderable(rect)) return rect;
      fallback ??= rect;
    }
    return fallback;
  }

  /**
   * Looks up `anchorId`, preferring a renderable match in `preferredWindow`,
   * then a renderable match elsewhere, then any mounted match.
   */
  findPreferred(anchorId: string, preferredWindow: string): AnchorRect | undefined {
    const preferred = this.get(preferredWindow, anchorId);
    if (preferred && isRenderable(preferred)) return preferred;
    return this.findAny(anchorId);
  }

  allInWindow(windowId: string): AnchorRect[] {
    return this.all().filter((rect) => rect.windowId === windowId);
  }

  /** Visible, named anchors in every window (the fresh-launch check uses it). */
  visibleNamedAnchors(): AnchorRect[] {
    return this.all().filter(isVisibleNamed);
  }

  /** Every registered anchor, ordered by window then anchor id. */
  all(): AnchorRect[] {
    return [...this.entries.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, rect]) => rect);
  }

  anchorIds(): Set<string> {
    return new Set([...this.entries.values()].map((rect) => rect.anchorId));
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
    this.seen.clear();
  }

  clone(): AnchorRegistry {
    const copy = new AnchorRegistry();
    for (const [key, rect] of this.entries) copy.entries.set(key, { ...rect });
    for (const [key, serial] of this.seen) copy.seen.set(key, serial);
    return copy;
  }
}
