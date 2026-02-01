import { exec } from "child_process";
import { promisify } from "util";
import { readFile, writeFile, access } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const execAsync = promisify(exec);

const GH_CONFIG_DIR = join(homedir(), ".config", "gh");
const GH_HOSTS_PATH = join(GH_CONFIG_DIR, "hosts.yml");

export async function isGhInstalled(): Promise<boolean> {
  try {
    await execAsync("gh --version");
    return true;
  } catch {
    return false;
  }
}

export async function getGhAuthStatus(): Promise<{
  authenticated: boolean;
  user: string | null;
}> {
  try {
    const { stdout } = await execAsync("gh auth status 2>&1");
    const userMatch = stdout.match(/Logged in to github\.com account (\S+)/i);
    return {
      authenticated: true,
      user: userMatch ? userMatch[1] : null,
    };
  } catch (error: any) {
    // gh auth status returns exit code 1 when not authenticated
    return { authenticated: false, user: null };
  }
}

export async function loginWithToken(token: string): Promise<boolean> {
  try {
    // Write token to stdin of gh auth login
    const { stdout, stderr } = await execAsync(
      `echo "${token}" | gh auth login --with-token`
    );
    return true;
  } catch (error: any) {
    console.error("GitHub CLI login failed:", error.message);
    return false;
  }
}

export async function logout(): Promise<void> {
  try {
    await execAsync("gh auth logout --hostname github.com -y");
  } catch {
    // Ignore errors if not logged in
  }
}

export async function readGhHosts(): Promise<string> {
  try {
    return await readFile(GH_HOSTS_PATH, "utf-8");
  } catch {
    return "";
  }
}

export async function validateToken(token: string): Promise<{
  valid: boolean;
  user: string | null;
  scopes: string[];
}> {
  try {
    const { stdout } = await execAsync(
      `curl -sS -H "Authorization: Bearer ${token}" https://api.github.com/user`
    );
    const data = JSON.parse(stdout);
    if (data.login) {
      return {
        valid: true,
        user: data.login,
        scopes: [], // Would need to parse headers for scopes
      };
    }
    return { valid: false, user: null, scopes: [] };
  } catch {
    return { valid: false, user: null, scopes: [] };
  }
}

export async function switchGhAuth(token: string | undefined): Promise<boolean> {
  if (!token) {
    return false;
  }

  const isInstalled = await isGhInstalled();
  if (!isInstalled) {
    return false;
  }

  // Logout current user
  await logout();

  // Login with new token
  return await loginWithToken(token);
}
