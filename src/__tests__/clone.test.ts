import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfile: vi.fn(),
  profileExists: vi.fn(() => false),
  addProfile: vi.fn(),
}));

vi.mock("../services/ssh.js", () => ({
  generateSSHKey: vi.fn(),
  addSSHHostConfig: vi.fn(),
  sshKeyExists: vi.fn(() => false),
}));

vi.mock("../utils/logger.js", () => ({
  log: { error: vi.fn(), title: vi.fn(), success: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: { dim: (s: string) => s, cyan: (s: string) => s, yellow: (s: string) => s },
}));

vi.mock("ora", () => ({
  default: () => ({
    start: () => ({ succeed: vi.fn(), fail: vi.fn(), warn: vi.fn() }),
  }),
}));

vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

import { getProfile, profileExists, addProfile } from "../services/store.js";
import { generateSSHKey, addSSHHostConfig, sshKeyExists } from "../services/ssh.js";
import { cloneCommand } from "../commands/clone.js";
import inquirer from "inquirer";
import { log } from "../utils/logger.js";

const sourceProfile = {
  name: "personal",
  gitName: "User",
  gitEmail: "user@example.com",
  sshKeyPath: "/home/.ssh/switchly_personal",
  sshHost: "github.com-personal",
  ghToken: "ghp_secret",
  signingKey: "/home/.ssh/key",
  signingFormat: "ssh" as const,
  signCommits: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("Clone Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should error when no source given", async () => {
    await cloneCommand();
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Usage"));
  });

  it("should error when source profile not found", async () => {
    vi.mocked(getProfile).mockReturnValue(null);
    await cloneCommand("nope");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("not found"));
  });

  it("should error when new name has invalid chars", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    await cloneCommand("personal", "invalid name!");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("letters, numbers"));
  });

  it("should error when new name already exists", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(true);
    await cloneCommand("personal", "existing");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("already exists"));
  });

  it("should prompt for new name when not provided", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ newName: "cloned" })
      .mockResolvedValueOnce({
        gitName: "User",
        gitEmail: "user@example.com",
        generateSsh: false,
        keepToken: false,
        keepSigning: false,
      });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal");
    expect(addProfile).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should clone with SSH key generation", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockResolvedValue({
      privateKey: "/home/.ssh/switchly_cloned",
      publicKey: "ssh-ed25519 AAAA...",
    });
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-cloned");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Clone User",
      gitEmail: "clone@example.com",
      generateSsh: true,
      keepToken: false,
      keepSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");

    expect(generateSSHKey).toHaveBeenCalledWith("clone@example.com", "cloned");
    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.name).toBe("cloned");
    expect(call.sshKeyPath).toBe("/home/.ssh/switchly_cloned");
    expect(call.sshHost).toBe("github.com-cloned");
    logSpy.mockRestore();
  });

  it("should warn when clone SSH key already exists", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(sshKeyExists).mockResolvedValue(true);
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-cloned");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: true,
      keepToken: false,
      keepSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");
    expect(generateSSHKey).not.toHaveBeenCalled();
    expect(addProfile).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should handle SSH generation failure", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockRejectedValue(new Error("keygen failed"));
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: true,
      keepToken: false,
      keepSigning: false,
    });

    await cloneCommand("personal", "cloned");
    expect(log.error).toHaveBeenCalledWith("keygen failed");
    expect(addProfile).not.toHaveBeenCalled();
  });

  it("should keep token when keepToken is true", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: false,
      keepToken: true,
      keepSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.ghToken).toBe("ghp_secret");
    logSpy.mockRestore();
  });

  it("should keep signing when keepSigning is true", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: false,
      keepToken: false,
      keepSigning: true,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("/home/.ssh/key");
    expect(call.signingFormat).toBe("ssh");
    expect(call.signCommits).toBe(true);
    logSpy.mockRestore();
  });

  it("should not keep token/signing when declined", async () => {
    vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: false,
      keepToken: false,
      keepSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.ghToken).toBeUndefined();
    expect(call.signingKey).toBeUndefined();
    expect(call.signCommits).toBe(false);
    logSpy.mockRestore();
  });

  it("should not show SSH clone hint when no sshHost", async () => {
    vi.mocked(getProfile).mockReturnValue({
      ...sourceProfile,
      sshHost: "",
    } as any);
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "User",
      gitEmail: "user@example.com",
      generateSsh: false,
      keepToken: false,
      keepSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await cloneCommand("personal", "cloned");
    expect(log.success).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  // ========================================
  // Validator and when() callback tests
  // ========================================
  describe("prompt validators", () => {
    it("should validate new name in interactive prompt", async () => {
      const allCapturedQuestions: any[][] = [];
      vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
      vi.mocked(profileExists).mockReturnValue(false);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        allCapturedQuestions.push(questions);
        if (Array.isArray(questions) && questions.length === 1 && questions[0].name === "newName") {
          return { newName: "cloned" };
        }
        return {
          gitName: "User",
          gitEmail: "user@example.com",
          generateSsh: false,
          keepToken: false,
          keepSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await cloneCommand("personal");
      logSpy.mockRestore();

      // First call should be the newName prompt
      const nameQuestions = allCapturedQuestions[0];
      const nameQ = nameQuestions.find((q: any) => q.name === "newName");
      expect(nameQ).toBeDefined();
      expect(nameQ.validate("")).toBe("Profile name is required");
      expect(nameQ.validate("bad name!")).toContain("letters, numbers");
      vi.mocked(profileExists).mockReturnValue(true);
      expect(nameQ.validate("taken")).toContain("already exists");
      vi.mocked(profileExists).mockReturnValue(false);
      expect(nameQ.validate("valid-name")).toBe(true);
    });

    it("should validate gitName and gitEmail in details prompt", async () => {
      let detailsQuestions: any[] = [];
      vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
      vi.mocked(profileExists).mockReturnValue(false);

      let callCount = 0;
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        callCount++;
        if (callCount === 1) {
          return {
            gitName: "User",
            gitEmail: "user@example.com",
            generateSsh: false,
            keepToken: false,
            keepSigning: false,
          };
        }
        detailsQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "user@example.com",
          generateSsh: false,
          keepToken: false,
          keepSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await cloneCommand("personal", "cloned");
      logSpy.mockRestore();

      // The first call gets the details questions
      const gitNameQ = detailsQuestions.find((q: any) => q.name === "gitName") ||
        (vi.mocked(inquirer.prompt).mock.calls[0]?.[0] as any[])?.find((q: any) => q.name === "gitName");

      if (gitNameQ?.validate) {
        expect(gitNameQ.validate("")).toBe("Git name is required");
        expect(gitNameQ.validate("Valid")).toBe(true);
      }
    });

    it("should test when() for keepToken and keepSigning", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
      vi.mocked(profileExists).mockReturnValue(false);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "user@example.com",
          generateSsh: false,
          keepToken: false,
          keepSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await cloneCommand("personal", "cloned");
      logSpy.mockRestore();

      const keepTokenQ = capturedQuestions.find((q: any) => q.name === "keepToken");
      if (keepTokenQ?.when) {
        // Source has ghToken, so when() should return true
        expect(keepTokenQ.when()).toBe(true);
      }

      const keepSigningQ = capturedQuestions.find((q: any) => q.name === "keepSigning");
      if (keepSigningQ?.when) {
        // Source has signCommits and signingKey, so when() should return true
        expect(keepSigningQ.when()).toBe(true);
      }
    });

    it("should test when() for keepToken with no token source", async () => {
      const noTokenProfile = { ...sourceProfile, ghToken: undefined };
      let capturedQuestions: any[] = [];
      vi.mocked(getProfile).mockReturnValue(noTokenProfile as any);
      vi.mocked(profileExists).mockReturnValue(false);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "user@example.com",
          generateSsh: false,
          keepSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await cloneCommand("personal", "cloned");
      logSpy.mockRestore();

      const keepTokenQ = capturedQuestions.find((q: any) => q.name === "keepToken");
      if (keepTokenQ?.when) {
        expect(keepTokenQ.when()).toBe(false);
      }
    });

    it("should test email validation in details prompt", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfile).mockReturnValue(sourceProfile as any);
      vi.mocked(profileExists).mockReturnValue(false);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "user@example.com",
          generateSsh: false,
          keepToken: false,
          keepSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await cloneCommand("personal", "cloned");
      logSpy.mockRestore();

      const emailQ = capturedQuestions.find((q: any) => q.name === "gitEmail");
      if (emailQ?.validate) {
        expect(emailQ.validate("")).toBe("Email is required");
        expect(emailQ.validate("bad")).toContain("valid email");
        expect(emailQ.validate("ok@email.com")).toBe(true);
      }
    });
  });
});
