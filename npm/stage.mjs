#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLATFORMS = [
  { name: "inkvein-linux-x64", target: "linux-x86_64", os: "linux", cpu: "x64" },
  { name: "inkvein-linux-arm64", target: "linux-arm64", os: "linux", cpu: "arm64" },
  { name: "inkvein-darwin-arm64", target: "macos-arm64", os: "darwin", cpu: "arm64" },
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--version" || flag === "--artifacts" || flag === "--out") {
      args[flag.slice(2)] = argv[++i];
    } else {
      throw new Error(`unknown argument: ${flag}`);
    }
  }
  if (!args.version || !args.artifacts || !args.out) {
    throw new Error("usage: node npm/stage.mjs --version X.Y.Z --artifacts DIR --out DIR");
  }
  args.version = args.version.replace(/^v/, "");
  return args;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { version, artifacts, out } = parseArgs(process.argv.slice(2));
const repoRoot = path.resolve(__dirname, "..");
const wrapperSrc = path.join(__dirname, "inkvein");
const basePkg = JSON.parse(fs.readFileSync(path.join(wrapperSrc, "package.json"), "utf8"));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const plat of PLATFORMS) {
  const binSrc = path.join(artifacts, plat.target, "inkvein");
  if (!fs.existsSync(binSrc)) {
    throw new Error(`missing binary for ${plat.target}: ${binSrc}`);
  }

  const pkgDir = path.join(out, plat.name);
  const binDir = path.join(pkgDir, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(binSrc, path.join(binDir, "inkvein"));
  fs.chmodSync(path.join(binDir, "inkvein"), 0o755);
  fs.copyFileSync(path.join(repoRoot, "LICENSE"), path.join(pkgDir, "LICENSE"));

  const platPkg = {
    name: plat.name,
    version,
    description: `${basePkg.description} (${plat.os}-${plat.cpu} binary)`,
    license: basePkg.license,
    repository: basePkg.repository,
    homepage: basePkg.homepage,
    bugs: basePkg.bugs,
    os: [plat.os],
    cpu: [plat.cpu],
    files: ["bin/"],
  };
  fs.writeFileSync(path.join(pkgDir, "package.json"), JSON.stringify(platPkg, null, 2) + "\n");
}

const wrapperOut = path.join(out, "inkvein");
fs.mkdirSync(path.join(wrapperOut, "bin"), { recursive: true });
fs.copyFileSync(path.join(wrapperSrc, "bin", "inkvein.js"), path.join(wrapperOut, "bin", "inkvein.js"));
fs.chmodSync(path.join(wrapperOut, "bin", "inkvein.js"), 0o755);
fs.copyFileSync(path.join(repoRoot, "README.md"), path.join(wrapperOut, "README.md"));
fs.copyFileSync(path.join(repoRoot, "LICENSE"), path.join(wrapperOut, "LICENSE"));

const wrapperPkg = {
  ...basePkg,
  version,
  optionalDependencies: Object.fromEntries(PLATFORMS.map((p) => [p.name, version])),
};
fs.writeFileSync(path.join(wrapperOut, "package.json"), JSON.stringify(wrapperPkg, null, 2) + "\n");

console.log(`Staged ${PLATFORMS.length + 1} npm packages for v${version} in ${out}`);
