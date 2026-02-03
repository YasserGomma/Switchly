import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(),
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  getActiveProfileName: vi.fn(),
}));

vi.mock("../services/git.js", () => ({
  setGitUser: vi.fn().mockResolvedValue(undefined),
  setSigningConfig: vi.fn().mockResolvedValue(undefined),
  disableSigning: vi.fn().mockResolvedValue(undefined),
  listGPGKeys: vi.fn().mockResolvedValue([]),
  listSSHKeys: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/gh.js", () => ({ validateToken: vi.fn() }));
vi.mock("../utils/logger.js", () => ({
  log: { error: vi.fn(), title: vi.fn(), success: vi.fn(), dim: vi.fn() },
}));
vi.mock("chalk", () => ({ default: { dim: (s: string) => s } }));
vi.mock("ora", () => ({
  default: () => ({
    start: () => ({ stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() }),
  }),
}));
vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

import { getProfiles, getProfile, updateProfile, getActiveProfileName } from "../services/store.js";
import { setGitUser, setSigningConfig, disableSigning, listGPGKeys, listSSHKeys } from "../services/git.js";
import { validateToken } from "../services/gh.js";
import { editCommand } from "../commands/edit.js";
import inquirer from "inquirer";
import { log } from "../utils/logger.js";

const baseProfile = {
  name: "personal",
  gitName: "Old",
  gitEmail: "old@example.com",
  sshKeyPath: "/.ssh/p",
  sshHost: "github.com-personal",
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("Edit Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should error when no profiles", async () => {
    vi.mocked(getProfiles).mockReturnValue([]);

    await editCommand();

    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("No profiles"));
  });

  it("should error when profile not found", async () => {
    vi.mocked(getProfiles).mockReturnValue([{ name: "personal" }] as any);
    vi.mocked(getProfile).mockReturnValue(null);

    await editCommand("missing");

    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("not found"));
  });

  it("should prompt for profile selection when no name given", async () => {
    const otherProfile = { ...baseProfile, name: "work" };
    vi.mocked(getProfiles).mockReturnValue([baseProfile, otherProfile] as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ profile: "personal" })
      .mockResolvedValueOnce({
        gitName: "User",
        gitEmail: "user@example.com",
        updateToken: false,
        updateSigning: false,
      });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand();

    expect(inquirer.prompt).toHaveBeenCalledTimes(2);
    expect(updateProfile).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should update profile when given name", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "New User",
      gitEmail: "new@example.com",
      updateToken: false,
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalledWith("personal", expect.objectContaining({
      gitName: "New User",
      gitEmail: "new@example.com",
    }));
    expect(log.success).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should update ghToken when updateToken is true", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: true,
      ghToken: "ghp_new_token",
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalledWith("personal", expect.objectContaining({
      ghToken: "ghp_new_token",
    }));
    logSpy.mockRestore();
  });

  it("should show correct messages for profile with ghToken and signCommits", async () => {
    const fullProfile = {
      ...baseProfile,
      ghToken: "ghp_existing",
      signCommits: true,
      signingFormat: "ssh",
      signingKey: "/home/.ssh/key",
    };
    vi.mocked(getProfiles).mockReturnValue([fullProfile] as any);
    vi.mocked(getProfile).mockReturnValue(fullProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should update signing to none (disable)", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: true,
      signingFormat: "none",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalledWith("personal", expect.objectContaining({
      signCommits: false,
      signingKey: undefined,
      signingFormat: undefined,
    }));
    logSpy.mockRestore();
  });

  it("should update signing with manual key", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: true,
      signingFormat: "gpg",
      signingKeyChoice: "__manual__",
      signingKeyManual: "DEADBEEF",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalledWith("personal", expect.objectContaining({
      signCommits: true,
      signingFormat: "gpg",
      signingKey: "DEADBEEF",
    }));
    logSpy.mockRestore();
  });

  it("should update signing with list selection key", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: true,
      signingFormat: "ssh",
      signingKeyChoice: "/home/.ssh/id_ed25519.pub",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(updateProfile).toHaveBeenCalledWith("personal", expect.objectContaining({
      signCommits: true,
      signingKey: "/home/.ssh/id_ed25519.pub",
    }));
    logSpy.mockRestore();
  });

  it("should re-apply config when editing active profile", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "New Name",
      gitEmail: "new@example.com",
      updateToken: false,
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(setGitUser).toHaveBeenCalledWith("New Name", "new@example.com");
    logSpy.mockRestore();
  });

  it("should re-apply signing config when editing active profile with signing enabled", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: true,
      signingFormat: "ssh",
      signingKeyChoice: "/home/.ssh/key",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(setSigningConfig).toHaveBeenCalledWith("/home/.ssh/key", "ssh", true);
    logSpy.mockRestore();
  });

  it("should disable signing when editing active profile and signing set to none", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: true,
      signingFormat: "none",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(disableSigning).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should fall back to original profile values when updates are empty on active profile", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "",
      gitEmail: "",
      updateToken: false,
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(setGitUser).toHaveBeenCalledWith(baseProfile.gitName, baseProfile.gitEmail);
    logSpy.mockRestore();
  });

  it("should handle re-apply failure gracefully", async () => {
    vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
    vi.mocked(getProfile).mockReturnValue(baseProfile as any);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(setGitUser).mockRejectedValue(new Error("git failed"));
    vi.mocked(inquirer.prompt).mockResolvedValue({
      gitName: "Old",
      gitEmail: "old@example.com",
      updateToken: false,
      updateSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await editCommand("personal");

    expect(log.error).toHaveBeenCalledWith("git failed");
    logSpy.mockRestore();
  });

  // ========================================
  // Validator and when() callback tests
  // ========================================
  describe("prompt validators", () => {
    it("should validate gitName and gitEmail", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
      vi.mocked(getProfile).mockReturnValue(baseProfile as any);
      vi.mocked(getActiveProfileName).mockReturnValue(null);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "u@example.com",
          updateToken: false,
          updateSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await editCommand("personal");
      logSpy.mockRestore();

      const gitNameQ = capturedQuestions.find((q: any) => q.name === "gitName");
      expect(gitNameQ.validate("")).toBe("Git name is required");
      expect(gitNameQ.validate("Valid")).toBe(true);

      const emailQ = capturedQuestions.find((q: any) => q.name === "gitEmail");
      expect(emailQ.validate("")).toBe("Email is required");
      expect(emailQ.validate("bad")).toContain("valid email");
      expect(emailQ.validate("ok@email.com")).toBe(true);
    });

    it("should validate ghToken", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
      vi.mocked(getProfile).mockReturnValue(baseProfile as any);
      vi.mocked(getActiveProfileName).mockReturnValue(null);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "u@example.com",
          updateToken: true,
          ghToken: "ghp_valid",
          updateSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await editCommand("personal");
      logSpy.mockRestore();

      const tokenQ = capturedQuestions.find((q: any) => q.name === "ghToken");
      expect(await tokenQ.validate("")).toBe("Token is required");
      vi.mocked(validateToken).mockResolvedValue({ valid: false, user: null, scopes: [] });
      expect(await tokenQ.validate("bad")).toContain("Invalid token");
      vi.mocked(validateToken).mockResolvedValue({ valid: true, user: "user", scopes: [] });
      expect(await tokenQ.validate("good")).toBe(true);
    });

    it("should validate signingKeyManual", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
      vi.mocked(getProfile).mockReturnValue(baseProfile as any);
      vi.mocked(getActiveProfileName).mockReturnValue(null);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "u@example.com",
          updateToken: false,
          updateSigning: true,
          signingFormat: "gpg",
          signingKeyChoice: "__manual__",
          signingKeyManual: "KEY",
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await editCommand("personal");
      logSpy.mockRestore();

      const manualQ = capturedQuestions.find((q: any) => q.name === "signingKeyManual");
      expect(manualQ.validate("")).toBe("Signing key is required");
      expect(manualQ.validate("KEY")).toBe(true);
    });

    it("should test when() conditions", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
      vi.mocked(getProfile).mockReturnValue(baseProfile as any);
      vi.mocked(getActiveProfileName).mockReturnValue(null);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "u@example.com",
          updateToken: false,
          updateSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await editCommand("personal");
      logSpy.mockRestore();

      const ghTokenQ = capturedQuestions.find((q: any) => q.name === "ghToken");
      expect(ghTokenQ.when({ updateToken: true })).toBe(true);
      expect(ghTokenQ.when({ updateToken: false })).toBe(false);

      const sigFormatQ = capturedQuestions.find((q: any) => q.name === "signingFormat");
      expect(sigFormatQ.when({ updateSigning: true })).toBe(true);
      expect(sigFormatQ.when({ updateSigning: false })).toBe(false);

      const sigKeyQ = capturedQuestions.find((q: any) => q.name === "signingKeyChoice");
      expect(sigKeyQ.when({ updateSigning: true, signingFormat: "ssh" })).toBe(true);
      expect(sigKeyQ.when({ updateSigning: true, signingFormat: "none" })).toBe(false);
      expect(sigKeyQ.when({ updateSigning: false, signingFormat: "ssh" })).toBe(false);

      const manualQ = capturedQuestions.find((q: any) => q.name === "signingKeyManual");
      expect(manualQ.when({ signingKeyChoice: "__manual__" })).toBe(true);
      expect(manualQ.when({ signingKeyChoice: "other" })).toBe(false);
    });

    it("should test signingKeyChoice choices builder", async () => {
      vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/key.pub"]);
      vi.mocked(listGPGKeys).mockResolvedValue(["ABCDEF12"]);

      let capturedQuestions: any[] = [];
      vi.mocked(getProfiles).mockReturnValue([baseProfile] as any);
      vi.mocked(getProfile).mockReturnValue(baseProfile as any);
      vi.mocked(getActiveProfileName).mockReturnValue(null);
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          gitName: "User",
          gitEmail: "u@example.com",
          updateToken: false,
          updateSigning: true,
          signingFormat: "ssh",
          signingKeyChoice: "/home/.ssh/key.pub",
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await editCommand("personal");
      logSpy.mockRestore();

      const sigKeyQ = capturedQuestions.find((q: any) => q.name === "signingKeyChoice");

      // SSH choices
      const sshChoices = await sigKeyQ.choices({ signingFormat: "ssh" });
      expect(sshChoices.some((c: any) => c.value === "/home/.ssh/key.pub")).toBe(true);
      expect(sshChoices.some((c: any) => c.value === "__manual__")).toBe(true);

      // GPG choices
      const gpgChoices = await sigKeyQ.choices({ signingFormat: "gpg" });
      expect(gpgChoices.some((c: any) => c.value === "ABCDEF12")).toBe(true);
      expect(gpgChoices.some((c: any) => c.value === "__manual__")).toBe(true);

      // Neither SSH nor GPG - only manual option
      const otherChoices = await sigKeyQ.choices({ signingFormat: "x509" });
      expect(otherChoices.length).toBe(1);
      expect(otherChoices[0].value).toBe("__manual__");
    });
  });
});
