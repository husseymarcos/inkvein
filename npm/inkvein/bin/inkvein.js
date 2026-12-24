#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");

const PLATFORMS = {
  "linux:x64": "inkvein-linux-x64",
  "linux:arm64": "inkvein-linux-arm64",
  "darwin:arm64": "inkvein-darwin-arm64",
};

const key = `${process.platform}:${process.arch}`;
const pkg = PLATFORMS[key];

if (!pkg) {
  console.error(
    `inkvein: no prebuilt binary for ${process.platform} (${process.arch}).\n` +
      `Prebuilt platforms: linux-x64, linux-arm64, darwin-arm64.\n` +
      `Build from source: https://github.com/husseymarcos/inkvein#install`
  );
  process.exit(1);
}

let binPath;
try {
  binPath = require.resolve(`${pkg}/bin/inkvein`);
} catch {
  console.error(
    `inkvein: optional dependency "${pkg}" was not installed.\n` +
      `Reinstall without --omit=optional, or install directly:\n` +
      `  curl -fsSL https://raw.githubusercontent.com/husseymarcos/inkvein/main/install.sh | sh`
  );
  process.exit(1);
}

const result = spawnSync(binPath, process.argv.slice(2), { stdio: "inherit" });

if (result.error) {
  console.error(`inkvein: failed to run ${binPath}: ${result.error.message}`);
  process.exit(1);
}

if (result.signal) {
  process.kill(process.pid, result.signal);
}

process.exit(result.status ?? 1);
