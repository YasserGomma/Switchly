import { readFile } from "fs/promises";
import { resolve } from "path";
import inquirer from "inquirer";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import { addProfile, profileExists, removeProfile } from "../services/store.js";
import type { ExportData, Profile } from "../types/index.js";

interface ImportOptions {
  merge?: boolean;
  overwrite?: boolean;
}

export async function importCommand(
  filePath?: string,
  options: ImportOptions = {}
): Promise<void> {
  if (!filePath) {
    log.error("Usage: switchly import <file>");
    console.log(chalk.dim("\nExample: switchly import switchly-profiles.json"));
    return;
  }

  const inputPath = resolve(filePath);
  let data: ExportData;

  // Read and parse the file
  try {
    const content = await readFile(inputPath, "utf-8");
    data = JSON.parse(content);
  } catch (error: any) {
    if (error.code === "ENOENT") {
      log.error(`File not found: ${inputPath}`);
    } else if (error instanceof SyntaxError) {
      log.error("Invalid JSON file.");
    } else {
      log.error(`Failed to read file: ${error.message}`);
    }
    return;
  }

  // Validate structure
  if (!data.profiles || !Array.isArray(data.profiles)) {
    log.error("Invalid export file: missing profiles array.");
    return;
  }

  if (data.profiles.length === 0) {
    log.info("No profiles found in export file.");
    return;
  }

  log.title("Import Profiles");

  if (data.version) {
    console.log(chalk.dim(`Export version: ${data.version}`));
  }
  if (data.exportedAt) {
    console.log(chalk.dim(`Exported at: ${new Date(data.exportedAt).toLocaleString()}`));
  }
  console.log(chalk.dim(`Profiles found: ${data.profiles.length}\n`));

  let imported = 0;
  let skipped = 0;
  let overwritten = 0;

  for (const profile of data.profiles) {
    // Validate required fields
    if (!profile.name || !profile.gitName || !profile.gitEmail) {
      log.warning(`Skipping invalid profile (missing required fields)`);
      skipped++;
      continue;
    }

    const exists = profileExists(profile.name);

    if (exists) {
      if (options.merge) {
        // Auto-skip existing
        log.dim(`  Skipped "${profile.name}" (already exists)`);
        skipped++;
        continue;
      }

      if (options.overwrite) {
        // Auto-overwrite
        removeProfile(profile.name);
        addProfile({ ...profile, createdAt: profile.createdAt || new Date().toISOString() });
        log.info(`  Overwritten "${profile.name}"`);
        overwritten++;
        continue;
      }

      // Interactive: ask what to do
      const { action } = await inquirer.prompt([
        {
          type: "list",
          name: "action",
          message: `Profile "${profile.name}" already exists. What to do?`,
          choices: [
            { name: "Skip", value: "skip" },
            { name: "Overwrite", value: "overwrite" },
            { name: "Import with different name", value: "rename" },
          ],
        },
      ]);

      if (action === "skip") {
        skipped++;
        continue;
      }

      if (action === "overwrite") {
        removeProfile(profile.name);
        addProfile({ ...profile, createdAt: profile.createdAt || new Date().toISOString() });
        overwritten++;
        continue;
      }

      if (action === "rename") {
        const { newName } = await inquirer.prompt([
          {
            type: "input",
            name: "newName",
            message: "New profile name:",
            validate: (input: string) => {
              if (!input.trim()) return "Name is required";
              if (!/^[a-z0-9-_]+$/i.test(input)) {
                return "Letters, numbers, hyphens, and underscores only";
              }
              if (profileExists(input)) return `"${input}" already exists`;
              return true;
            },
          },
        ]);

        addProfile({
          ...profile,
          name: newName.toLowerCase(),
          sshHost: `github.com-${newName.toLowerCase()}`,
          createdAt: new Date().toISOString(),
        });
        imported++;
        continue;
      }
    } else {
      addProfile({ ...profile, createdAt: profile.createdAt || new Date().toISOString() });
      imported++;
    }
  }

  console.log();
  log.success("Import complete.");
  console.log(chalk.dim(`  Imported:    ${imported}`));
  console.log(chalk.dim(`  Overwritten: ${overwritten}`));
  console.log(chalk.dim(`  Skipped:     ${skipped}`));

  if (imported > 0 || overwritten > 0) {
    console.log(
      chalk.yellow("\nNote: SSH keys are not imported. You may need to generate new keys.")
    );
    console.log(chalk.dim("Use `switchly edit <profile>` or `switchly add` to set up SSH keys."));
  }
}
