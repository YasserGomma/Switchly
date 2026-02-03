import { writeFile } from "fs/promises";
import { resolve } from "path";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import { getProfiles } from "../services/store.js";
import type { ExportData, Profile } from "../types/index.js";

interface ExportOptions {
  includeTokens?: boolean;
}

export async function exportCommand(
  filePath?: string,
  options: ExportOptions = {}
): Promise<void> {
  const profiles = getProfiles();

  if (profiles.length === 0) {
    log.info("No profiles to export.");
    return;
  }

  const outputPath = resolve(filePath || "switchly-profiles.json");

  // Strip tokens by default for security
  const exportProfiles: Profile[] = profiles.map((p) => {
    if (options.includeTokens) return { ...p };
    const { ghToken, ...rest } = p;
    return rest as Profile;
  });

  const exportData: ExportData = {
    version: "1.0.4",
    exportedAt: new Date().toISOString(),
    profiles: exportProfiles,
  };

  try {
    await writeFile(outputPath, JSON.stringify(exportData, null, 2), "utf-8");
    log.success(`Exported ${profiles.length} profile(s) to ${outputPath}`);

    if (!options.includeTokens) {
      log.dim("  GitHub tokens were excluded. Use --include-tokens to include them.");
    } else {
      log.warning("Export includes GitHub tokens. Keep this file secure!");
    }
  } catch (error: any) {
    log.error(`Failed to write export file: ${error.message}`);
  }
}
