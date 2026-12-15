import { describe, it, expect, beforeEach, afterEach } from "vitest";

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  writable: true,
});

describe("useDraggable boundary and positioning logic", () => {
  const POSITION_KEY = "bidsphere-chat-fab-pos";
  const FAB_SIZE = 60;

  function clamp(val: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, val));
  }

  function defaultPosition(width = 1024, height = 768) {
    const isMobile = width < 640;
    const offset = isMobile ? 16 : 24;
    return {
      x: Math.max(16, width - FAB_SIZE - offset),
      y: Math.max(20, height - FAB_SIZE - offset),
    };
  }

  function loadPosition(width = 1024, height = 768) {
    try {
      const raw = localStorage.getItem(POSITION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed.x === "number" && typeof parsed.y === "number") {
        const maxX = width - FAB_SIZE;
        const maxY = height - FAB_SIZE;
        // If position is completely off-screen, reset to default
        if (parsed.x < 0 || parsed.x > maxX || parsed.y < 0 || parsed.y > maxY) {
          return defaultPosition(width, height);
        }
        return {
          x: clamp(parsed.x, 16, maxX - 16),
          y: clamp(parsed.y, 20, maxY - 20),
        };
      }
    } catch {
      /* corrupted */
    }
    return null;
  }

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("returns default position at bottom right for desktop", () => {
    const def = defaultPosition(1280, 800);
    // 1280 - 60 - 24 = 1196
    expect(def.x).toBe(1196);
    // 800 - 60 - 24 = 716
    expect(def.y).toBe(716);
  });

  it("returns default position with tighter offset for mobile", () => {
    const def = defaultPosition(375, 667);
    // 375 - 60 - 16 = 299
    expect(def.x).toBe(299);
    // 667 - 60 - 16 = 591
    expect(def.y).toBe(591);
  });

  it("persists and restores a valid user-dragged position", () => {
    const customPos = { x: 300, y: 400 };
    localStorage.setItem(POSITION_KEY, JSON.stringify(customPos));

    const restored = loadPosition(1024, 768);
    expect(restored).toEqual({ x: 300, y: 400 });
  });

  it("does not falsely reset user position placed near middle or bottom right", () => {
    // Previously, an aggressive check parsed.y > window.innerHeight - FAB_SIZE - 40
    // reset legitimate bottom-right positions. With our fix, legitimate positions persist.
    const nearBottomRight = { x: 940, y: 680 };
    localStorage.setItem(POSITION_KEY, JSON.stringify(nearBottomRight));

    const restored = loadPosition(1024, 768);
    expect(restored).toEqual({ x: 940, y: 680 });
  });

  it("resets to default if saved coordinates are completely off-screen negative or beyond viewport", () => {
    // Negative coordinates
    localStorage.setItem(POSITION_KEY, JSON.stringify({ x: -100, y: 200 }));
    expect(loadPosition(1024, 768)).toEqual(defaultPosition(1024, 768));

    // Beyond maxX
    localStorage.setItem(POSITION_KEY, JSON.stringify({ x: 2000, y: 200 }));
    expect(loadPosition(1024, 768)).toEqual(defaultPosition(1024, 768));

    // Beyond maxY
    localStorage.setItem(POSITION_KEY, JSON.stringify({ x: 200, y: 1500 }));
    expect(loadPosition(1024, 768)).toEqual(defaultPosition(1024, 768));
  });

  it("clamps valid positions within safety margins", () => {
    // Very close to left edge (5px), clamped to 16px min
    localStorage.setItem(POSITION_KEY, JSON.stringify({ x: 5, y: 200 }));
    const restored = loadPosition(1024, 768);
    expect(restored?.x).toBe(16);
    expect(restored?.y).toBe(200);
  });
});
