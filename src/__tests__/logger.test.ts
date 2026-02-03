import { describe, it, expect, vi, beforeEach } from "vitest";

import { log, colors } from "../utils/logger.js";

describe("Logger", () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("log.info should call console.log", () => {
    log.info("test");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.success should call console.log", () => {
    log.success("ok");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.warning should call console.log", () => {
    log.warning("warn");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.error should call console.log", () => {
    log.error("err");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.dim should call console.log", () => {
    log.dim("dim");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.title should call console.log", () => {
    log.title("Title");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("log.profile should return active indicator for active profile", () => {
    const result = log.profile("work", true);
    expect(result).toContain("work");
  });

  it("log.profile should return inactive indicator for inactive profile", () => {
    const result = log.profile("personal", false);
    expect(result).toContain("personal");
  });

  it("colors should expose chalk-like functions", () => {
    expect(colors.primary).toBeDefined();
    expect(colors.success).toBeDefined();
    expect(colors.warning).toBeDefined();
    expect(colors.error).toBeDefined();
    expect(colors.dim).toBeDefined();
    expect(colors.bold).toBeDefined();
  });
});
