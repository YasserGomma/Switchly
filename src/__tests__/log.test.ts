import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock store
const mockHistory: any[] = [];

vi.mock("../services/store.js", () => ({
  getHistory: vi.fn(() => [...mockHistory]),
  clearHistory: vi.fn(() => {
    mockHistory.length = 0;
  }),
}));

// Mock logger
vi.mock("../utils/logger.js", () => ({
  log: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    dim: vi.fn(),
    title: vi.fn(),
  },
}));

// Mock chalk to return plain strings for testability
vi.mock("chalk", () => ({
  default: {
    dim: (s: string) => s,
    white: (s: string) => s,
    green: (s: string) => s,
    blue: (s: string) => s,
    cyan: (s: string) => s,
    magenta: (s: string) => s,
    yellow: (s: string) => s,
    red: (s: string) => s,
    bold: { cyan: (s: string) => s },
  },
}));

import { logCommand } from "../commands/log.js";
import { getHistory, clearHistory } from "../services/store.js";
import { log } from "../utils/logger.js";
import type { SwitchEvent } from "../types/index.js";

describe("Log Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHistory.length = 0;
  });

  it("should show message when history is empty", async () => {
    await logCommand();

    expect(log.info).toHaveBeenCalledWith("No switch history yet.");
  });

  it("should display history entries", async () => {
    mockHistory.push(
      {
        from: "personal",
        to: "work",
        timestamp: "2026-02-03T10:00:00.000Z",
        trigger: "manual" as const,
      },
      {
        from: "work",
        to: "personal",
        timestamp: "2026-02-03T14:00:00.000Z",
        trigger: "auto" as const,
      }
    );

    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await logCommand();

    expect(log.title).toHaveBeenCalledWith("Switch History");
    // Should have logged entries (at least the 2 events + summary)
    expect(consoleSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    consoleSpy.mockRestore();
  });

  it("should respect --number limit", async () => {
    for (let i = 0; i < 30; i++) {
      mockHistory.push({
        from: null,
        to: `profile-${i}`,
        timestamp: new Date(2026, 0, 1, i).toISOString(),
        trigger: "manual" as const,
      });
    }

    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await logCommand({ number: "5" });

    // Check the summary line mentions showing 5 of 30
    const summaryCall = consoleSpy.mock.calls.find((c) =>
      String(c[0]).includes("5") && String(c[0]).includes("30")
    );
    expect(summaryCall).toBeTruthy();
    consoleSpy.mockRestore();
  });

  it("should show most recent entries first", async () => {
    mockHistory.push(
      { from: null, to: "first", timestamp: "2026-01-01T01:00:00Z", trigger: "manual" as const },
      { from: "first", to: "second", timestamp: "2026-01-01T02:00:00Z", trigger: "manual" as const }
    );

    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await logCommand();

    // Find the first entry logged (after the title) - should be "second" (most recent)
    const entryLogs = consoleSpy.mock.calls.filter((c) =>
      String(c[0]).includes("->")
    );
    expect(entryLogs.length).toBe(2);
    expect(String(entryLogs[0][0])).toContain("second");
    expect(String(entryLogs[1][0])).toContain("first");
    consoleSpy.mockRestore();
  });

  it("should clear history with --clear flag", async () => {
    mockHistory.push({
      from: null,
      to: "test",
      timestamp: "2026-01-01T00:00:00Z",
      trigger: "manual" as const,
    });

    await logCommand({ clear: true });

    expect(clearHistory).toHaveBeenCalled();
    expect(log.success).toHaveBeenCalledWith("Switch history cleared.");
  });

  it("should display bind trigger type", async () => {
    mockHistory.push({
      from: "personal",
      to: "work",
      timestamp: "2026-02-03T10:00:00.000Z",
      trigger: "bind" as const,
    });

    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await logCommand();

    expect(consoleSpy.mock.calls.some((c) => String(c[0]).includes("bind"))).toBe(true);
    consoleSpy.mockRestore();
  });
});
