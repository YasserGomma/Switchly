import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock child_process
vi.mock("child_process", () => ({
  exec: vi.fn(),
}));

// Mock fs/promises
vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  access: vi.fn(),
}));

import { exec } from "child_process";
import { readFile } from "fs/promises";
import {
  isGhInstalled,
  getGhAuthStatus,
  loginWithToken,
  logout,
  validateToken,
  switchGhAuth,
  readGhHosts,
} from "../services/gh.js";

function mockExecResolve(stdout: string, stderr = "") {
  vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
    cb(null, { stdout, stderr });
    return {} as any;
  });
}

function mockExecReject(message = "Command failed", stdout = "", stderr = "") {
  vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
    const error: any = new Error(message);
    error.stdout = stdout;
    error.stderr = stderr;
    cb(error, { stdout, stderr });
    return {} as any;
  });
}

describe("GitHub CLI Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ========================================
  // isGhInstalled
  // ========================================
  describe("isGhInstalled", () => {
    it("should return true when gh is installed", async () => {
      mockExecResolve("gh version 2.40.0 (2024-01-01)");
      const result = await isGhInstalled();
      expect(result).toBe(true);
    });

    it("should return false when gh is not installed", async () => {
      mockExecReject("command not found");
      const result = await isGhInstalled();
      expect(result).toBe(false);
    });
  });

  // ========================================
  // getGhAuthStatus
  // ========================================
  describe("getGhAuthStatus", () => {
    it("should return authenticated with user when logged in", async () => {
      mockExecResolve("Logged in to github.com account YasserGomma");
      const result = await getGhAuthStatus();
      expect(result.authenticated).toBe(true);
      expect(result.user).toBe("YasserGomma");
    });

    it("should return authenticated true but null user when output format changes", async () => {
      mockExecResolve("Some other format from gh");
      const result = await getGhAuthStatus();
      expect(result.authenticated).toBe(true);
      expect(result.user).toBeNull();
    });

    it("should return not authenticated on error", async () => {
      mockExecReject("not logged in");
      const result = await getGhAuthStatus();
      expect(result.authenticated).toBe(false);
      expect(result.user).toBeNull();
    });
  });

  // ========================================
  // loginWithToken
  // ========================================
  describe("loginWithToken", () => {
    it("should return true on success", async () => {
      mockExecResolve("");
      const result = await loginWithToken("ghp_test123");
      expect(result).toBe(true);
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("gh auth login --with-token"),
        expect.any(Function)
      );
    });

    it("should return false on failure", async () => {
      mockExecReject("auth failed");
      const result = await loginWithToken("bad_token");
      expect(result).toBe(false);
    });
  });

  // ========================================
  // logout
  // ========================================
  describe("logout", () => {
    it("should call gh auth logout", async () => {
      mockExecResolve("");
      await logout();
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("gh auth logout"),
        expect.any(Function)
      );
    });

    it("should not throw on error", async () => {
      mockExecReject("not logged in");
      await expect(logout()).resolves.toBeUndefined();
    });
  });

  // ========================================
  // validateToken
  // ========================================
  describe("validateToken", () => {
    it("should return valid with user for a good token", async () => {
      mockExecResolve(JSON.stringify({ login: "TestUser", id: 12345 }));
      const result = await validateToken("ghp_valid_token");
      expect(result.valid).toBe(true);
      expect(result.user).toBe("TestUser");
    });

    it("should return invalid for bad token", async () => {
      mockExecResolve(JSON.stringify({ message: "Bad credentials" }));
      const result = await validateToken("ghp_bad_token");
      expect(result.valid).toBe(false);
      expect(result.user).toBeNull();
    });

    it("should return invalid on network error", async () => {
      mockExecReject("network error");
      const result = await validateToken("ghp_token");
      expect(result.valid).toBe(false);
      expect(result.user).toBeNull();
    });

    it("should return invalid on malformed JSON response", async () => {
      mockExecResolve("not json");
      const result = await validateToken("ghp_token");
      expect(result.valid).toBe(false);
    });
  });

  // ========================================
  // switchGhAuth
  // ========================================
  describe("switchGhAuth", () => {
    it("should return false when no token provided", async () => {
      const result = await switchGhAuth(undefined);
      expect(result).toBe(false);
      expect(exec).not.toHaveBeenCalled();
    });

    it("should return false when gh is not installed", async () => {
      mockExecReject("not found");
      const result = await switchGhAuth("ghp_token");
      expect(result).toBe(false);
    });

    it("should logout and login with new token", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        calls.push(_cmd as string);
        cb(null, { stdout: "", stderr: "" });
        return {} as any;
      });

      const result = await switchGhAuth("ghp_new_token");
      expect(result).toBe(true);

      // Should call: gh --version, gh auth logout, echo token | gh auth login
      expect(calls.some((c) => c.includes("--version"))).toBe(true);
      expect(calls.some((c) => c.includes("logout"))).toBe(true);
      expect(calls.some((c) => c.includes("login"))).toBe(true);
    });
  });

  // ========================================
  // readGhHosts
  // ========================================
  describe("readGhHosts", () => {
    it("should return file content", async () => {
      vi.mocked(readFile).mockResolvedValue("github.com:\n  user: test\n");
      const result = await readGhHosts();
      expect(result).toContain("github.com");
    });

    it("should return empty string when file doesn't exist", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      const result = await readGhHosts();
      expect(result).toBe("");
    });
  });
});
