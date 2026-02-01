import chalk from "chalk";

export const log = {
  info: (msg: string) => console.log(chalk.blue("ℹ"), msg),
  success: (msg: string) => console.log(chalk.green("✔"), msg),
  warning: (msg: string) => console.log(chalk.yellow("⚠"), msg),
  error: (msg: string) => console.log(chalk.red("✖"), msg),
  dim: (msg: string) => console.log(chalk.dim(msg)),
  title: (msg: string) => console.log(chalk.bold.cyan(`\n${msg}\n`)),
  profile: (name: string, active: boolean) => {
    const indicator = active ? chalk.green("● ") : chalk.dim("○ ");
    const nameStr = active ? chalk.bold.green(name) : chalk.white(name);
    return `${indicator}${nameStr}`;
  },
};

export const colors = {
  primary: chalk.cyan,
  success: chalk.green,
  warning: chalk.yellow,
  error: chalk.red,
  dim: chalk.dim,
  bold: chalk.bold,
};
