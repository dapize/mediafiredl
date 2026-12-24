import path from "node:path";
import process from "node:process";

import { $ } from "bun";

// Extra arguments, e.g. --target=bun-linux-x64 --outfile ./bin/mediafiredl
const args = process.argv.slice(2);
const target = args.find((arg) => arg.startsWith("--target="));
const isWindows = target ? target.includes("windows") : process.platform === "win32";

// Bun only accepts the icon when compiling for Windows
const icon = isWindows ? ["--windows-icon=./assets/icon.ico"] : [];

// The name of the binary in the releases, for the "upgrade" command
const releaseAsset = JSON.stringify(path.basename(args[args.indexOf("--outfile") + 1]));

await $`bun build --compile --aot --trim --minify --no-compile-autoload-dotenv --no-compile-autoload-bunfig --define RELEASE_ASSET=${releaseAsset} ${icon} ./src/cli/commands.ts ${args}`;
