import process from "node:process";

import { $ } from "bun";

// Names of the binaries in the GitHub releases, for the "upgrade" command
const releaseAssets = {
  "linux-arm64": "mediafiredl_linux-arm64",
  "linux-x64": "mediafiredl_linux",
  "darwin-arm64": "mediafiredl_macos-arm64",
  "darwin-x64": "mediafiredl_macos-intel",
  "windows-arm64": "mediafiredl_win-arm64.exe",
  "windows-x64": "mediafiredl_win-x86_64.exe",
};

const args = process.argv.slice(2);
const targetArg = args.find((arg) => arg.startsWith("--target="));
const currentOs = process.platform === "win32" ? "windows" : process.platform;
const target = targetArg ? targetArg.replace("--target=bun-", "") : `${currentOs}-${process.arch}`;

// Leaves out the icon on the other systems, as Bun only accepts it when compiling for Windows
const icon = target.startsWith("windows") ? ["--windows-icon=./assets/icon.ico"] : [];

// Not defined for the platforms without a binary in the releases, as they cannot be upgraded
const releaseAsset = releaseAssets[target];
const define = releaseAsset ? ["--define", `RELEASE_ASSET=${JSON.stringify(releaseAsset)}`] : [];

await $`bun build --compile --aot --trim --minify --no-compile-autoload-dotenv --no-compile-autoload-bunfig ${define} ${icon} ./src/cli/commands.ts ${args}`;
