import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export async function getGitConfig(
  key: string,
  global = true
): Promise<string | null> {
  try {
    const flag = global ? "--global" : "--local";
    const { stdout } = await execAsync(`git config ${flag} ${key}`);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function setGitConfig(
  key: string,
  value: string,
  global = true
): Promise<void> {
  const flag = global ? "--global" : "--local";
  await execAsync(`git config ${flag} ${key} "${value}"`);
}

export async function unsetGitConfig(key: string, global = true): Promise<void> {
  try {
    const flag = global ? "--global" : "--local";
    await execAsync(`git config ${flag} --unset ${key}`);
  } catch {
    // Ignore errors if key doesn't exist
  }
}

export async function getCurrentGitUser(): Promise<{
  name: string | null;
  email: string | null;
}> {
  const [name, email] = await Promise.all([
    getGitConfig("user.name"),
    getGitConfig("user.email"),
  ]);
  return { name, email };
}

export async function setGitUser(name: string, email: string): Promise<void> {
  // Run sequentially to avoid git config lock conflicts
  await setGitConfig("user.name", name);
  await setGitConfig("user.email", email);
}

export async function isGitRepo(): Promise<boolean> {
  try {
    await execAsync("git rev-parse --git-dir");
    return true;
  } catch {
    return false;
  }
}

export async function getRepoRemoteUrl(): Promise<string | null> {
  try {
    const { stdout } = await execAsync("git remote get-url origin");
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function setRepoRemoteUrl(url: string): Promise<void> {
  await execAsync(`git remote set-url origin "${url}"`);
}

export async function updateRemoteForProfile(profileName: string): Promise<boolean> {
  const currentUrl = await getRepoRemoteUrl();
  if (!currentUrl) return false;

  // Check if it's a GitHub SSH URL
  const sshMatch = currentUrl.match(/^git@github\.com[^:]*:(.+)$/);
  if (sshMatch) {
    const repoPath = sshMatch[1];
    const newUrl = `git@github.com-${profileName}:${repoPath}`;
    await setRepoRemoteUrl(newUrl);
    return true;
  }

  return false;
}

// ============================================
// Commit Signing Configuration
// ============================================

export interface SigningConfig {
  signingKey: string | null;
  signingFormat: string | null;
  signCommits: boolean;
}

export async function getSigningConfig(): Promise<SigningConfig> {
  const [signingKey, signingFormat, gpgSign] = await Promise.all([
    getGitConfig("user.signingkey"),
    getGitConfig("gpg.format"),
    getGitConfig("commit.gpgsign"),
  ]);

  return {
    signingKey,
    signingFormat,
    signCommits: gpgSign === "true",
  };
}

export async function setSigningConfig(
  signingKey: string | undefined,
  signingFormat: "gpg" | "ssh" | undefined,
  signCommits: boolean | undefined
): Promise<void> {
  // Run sequentially to avoid git config lock conflicts
  if (signingKey) {
    await setGitConfig("user.signingkey", signingKey);
  } else {
    await unsetGitConfig("user.signingkey");
  }

  if (signingFormat) {
    await setGitConfig("gpg.format", signingFormat);
    // For SSH signing, also set the allowed signers file path
    if (signingFormat === "ssh") {
      await setGitConfig("gpg.ssh.allowedSignersFile", "~/.ssh/allowed_signers");
    }
  } else {
    await unsetGitConfig("gpg.format");
  }

  if (signCommits !== undefined) {
    await setGitConfig("commit.gpgsign", signCommits ? "true" : "false");
  }
}

export async function disableSigning(): Promise<void> {
  await setGitConfig("commit.gpgsign", "false");
}

export async function listGPGKeys(): Promise<string[]> {
  try {
    const { stdout } = await execAsync("gpg --list-secret-keys --keyid-format=long 2>/dev/null");
    const matches = stdout.match(/sec\s+\w+\/([A-F0-9]+)/gi) || [];
    return matches.map((m) => m.split("/")[1]);
  } catch {
    return [];
  }
}

export async function listSSHKeys(): Promise<string[]> {
  try {
    const { stdout } = await execAsync("ls ~/.ssh/*.pub 2>/dev/null");
    return stdout.trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
}
