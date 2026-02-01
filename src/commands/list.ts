import chalk from "chalk";
import { log } from "../utils/logger.js";
import { getProfiles, getActiveProfileName } from "../services/store.js";

export async function listCommand(): Promise<void> {
  const profiles = getProfiles();
  const activeProfileName = getActiveProfileName();

  if (profiles.length === 0) {
    log.info("No profiles configured yet.");
    console.log(chalk.dim("\nRun `switchly add` to create your first profile."));
    return;
  }

  log.title("GitHub Profiles");

  for (const profile of profiles) {
    const isActive = profile.name === activeProfileName;
    const indicator = isActive ? chalk.green("● ") : chalk.dim("○ ");
    const nameStr = isActive
      ? chalk.bold.green(profile.name)
      : chalk.white(profile.name);

    console.log(`${indicator}${nameStr}`);
    console.log(chalk.dim(`    Name:  ${profile.gitName}`));
    console.log(chalk.dim(`    Email: ${profile.gitEmail}`));

    if (profile.sshHost) {
      console.log(chalk.dim(`    SSH:   ${profile.sshHost}`));
    }

    if (profile.ghToken) {
      console.log(chalk.dim(`    GH:    ✓ Token configured`));
    }

    if (profile.signCommits && profile.signingKey) {
      const keyName = profile.signingKey.split("/").pop();
      console.log(chalk.dim(`    Sign:  ✓ ${profile.signingFormat?.toUpperCase()} (${keyName})`));
    }

    console.log();
  }

  if (!activeProfileName) {
    console.log(chalk.yellow("No active profile. Run `switchly use <profile>` to activate one."));
  }
}
