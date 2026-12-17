// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// The three.js lazy boundary. The home page, its game section, the /games hub and the game
// registry are on every visitor's first load; three.js must only ever arrive through a dynamic
// import() (next/dynamic or a bare import()), never through a static one. This walks the static
// import graph from those roots and fails on the first file that crosses the line, printing the
// chain that got there. It began as Failover's lazy-boundary test; Failover was removed
// (T-22786) and the generic three.js half stayed, because Orbital Dodge and the background scene
// still depend on it.

const REAL_SRC = path.resolve(__dirname, "..");
const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs"];

const ROOTS = [
  "components/game/registry.tsx",
  "app/games/games-client.tsx",
  "components/sections/game.tsx",
  "app/page.tsx",
];

/** Strip comments, keeping string literals intact so a `//` in a URL survives. */
function stripComments(text: string): string {
  return text.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_match, literal: string | undefined) => literal ?? "",
  );
}

/**
 * The specifiers a file imports statically: `import x from`, `import "x"`,
 * `export ... from`, `require("x")` and `import x = require("x")`. `import(...)`
 * is the lazy boundary and is not followed; `import type` and `export type` are
 * erased by the compiler and are not edges.
 */
function staticSpecifiers(text: string): string[] {
  const found: string[] = [];
  const code = stripComments(text);
  const statement =
    /(?:^|[\s;}])(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]*?\s*from\s*)?["']([^"'\n]+)["']/g;
  for (const match of code.matchAll(statement)) {
    if (match[1] === undefined && match[2] !== undefined) found.push(match[2]);
  }
  const call = /(?:^|[^\w.$])require\s*\(\s*["']([^"'\n]+)["']\s*\)/g;
  for (const match of code.matchAll(call)) {
    if (match[1] !== undefined) found.push(match[1]);
  }
  return found;
}

// TypeScript's bundler resolution lets "./x.js" name ./x.ts (and Turbopack follows it).
const SOURCE_FOR = new Map([
  [".js", [".ts", ".tsx"]],
  [".jsx", [".tsx"]],
  [".mjs", [".mts"]],
]);

type Target = { kind: "file"; file: string } | { kind: "package"; name: string };

function resolve(srcRoot: string, from: string, specifier: string): Target | null {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
    return { kind: "package", name: specifier };
  }
  const base = specifier.startsWith("@/")
    ? path.resolve(srcRoot, specifier.slice(2))
    : path.resolve(path.dirname(from), specifier);
  const ext = path.extname(base);
  const swapped = (SOURCE_FOR.get(ext) ?? []).map((source) => base.slice(0, -ext.length) + source);
  for (const candidate of [
    base,
    ...swapped,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      // CSS, JSON and other assets carry no imports of their own.
      return EXTENSIONS.includes(path.extname(candidate))
        ? { kind: "file", file: candidate }
        : null;
    }
  }
  return null;
}

/** Why `target` may not be reached statically (three.js, nothing else), or null if it may. */
function forbidden(_srcRoot: string, target: Target): string | null {
  if (target.kind === "package") {
    return target.name === "three" || target.name.startsWith("three/") ? target.name : null;
  }
  return null;
}

/** Every forbidden module the roots reach statically, each with the chain that reached it. */
function findViolations(
  srcRoot: string,
  roots: readonly string[],
  isForbidden: (srcRoot: string, target: Target) => string | null = forbidden,
): string[] {
  const violations: string[] = [];
  const parent = new Map<string, string | null>();
  const queue: string[] = [];
  for (const root of roots) {
    const file = path.join(srcRoot, root);
    if (!parent.has(file)) {
      parent.set(file, null);
      queue.push(file);
    }
  }

  const chain = (file: string): string => {
    const steps: string[] = [];
    for (let at: string | null = file; at !== null; at = parent.get(at) ?? null) {
      steps.unshift(path.relative(srcRoot, at).split(path.sep).join("/"));
    }
    return steps.join(" -> ");
  };

  while (queue.length > 0) {
    const file = queue.shift() as string;
    for (const specifier of staticSpecifiers(readFileSync(file, "utf8"))) {
      const target = resolve(srcRoot, file, specifier);
      if (target === null) continue;
      const bad = isForbidden(srcRoot, target);
      if (bad !== null) violations.push(`${chain(file)} -> ${bad}`);
      if (target.kind === "file" && !parent.has(target.file)) {
        parent.set(target.file, file);
        queue.push(target.file);
      }
    }
  }
  return violations;
}

describe("the three.js lazy boundary", () => {
  it("keeps three out of the static graph of every first-load root", () => {
    for (const root of ROOTS) expect(existsSync(path.join(REAL_SRC, root))).toBe(true);
    expect(findViolations(REAL_SRC, ROOTS)).toEqual([]);
  });
});

describe("the guard itself", () => {
  let dir: string | null = null;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  function tree(files: Record<string, string>): string {
    dir = mkdtempSync(path.join(os.tmpdir(), "three-import-graph-"));
    for (const [rel, text] of Object.entries(files)) {
      const full = path.join(dir, rel);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
    return dir;
  }

  it("catches a static import of three two hops from a root, and names the chain", () => {
    const src = tree({
      "root.tsx": 'import { Poster } from "./components/poster";\n',
      "components/poster.tsx":
        'import { Scene } from "@/components/scene";\nexport const Poster = Scene;\n',
      "components/scene.ts": 'import * as THREE from "three";\nexport const Scene = THREE;\n',
    });
    expect(findViolations(src, ["root.tsx"])).toEqual([
      "root.tsx -> components/poster.tsx -> components/scene.ts -> three",
    ]);
  });

  it("catches three and its subpaths through re-exports, side-effect imports and require()", () => {
    const src = tree({
      "root.tsx": 'export * from "./barrel";\nimport "./side";\nconst t = require("three");\n',
      "barrel.ts": 'export { WebGLRenderer } from "three/webgpu";\n',
      "side.ts": 'import {\n  WebGLRenderer,\n} from "three";\n',
    });
    expect(findViolations(src, ["root.tsx"]).sort()).toEqual([
      "root.tsx -> barrel.ts -> three/webgpu",
      "root.tsx -> side.ts -> three",
      "root.tsx -> three",
    ]);
  });

  it("follows a .js-suffixed specifier for a .ts file and an import = require()", () => {
    const src = tree({
      "root.tsx": 'import scene = require("./scene.jsx");\nexport { x } from "./util.js";\n',
      "scene.tsx": 'import "three";\n',
      "util.ts": 'export { x } from "three/addons/controls/OrbitControls.js";\n',
    });
    expect(findViolations(src, ["root.tsx"]).sort()).toEqual([
      "root.tsx -> scene.tsx -> three",
      "root.tsx -> util.ts -> three/addons/controls/OrbitControls.js",
    ]);
  });

  it("lets dynamic imports, type-only imports, comments and lookalike packages through", () => {
    const src = tree({
      "root.tsx": [
        'import dynamic from "next/dynamic";',
        'import type { Mesh } from "three";',
        '// import * as THREE from "three";',
        '/* import * as THREE from "three"; */',
        'import { Canvas } from "@react-three/fiber";',
        'import { x } from "three-stdlib";',
        'const Game = dynamic(() => import("./game"), { ssr: false });',
        'const load = () => import("three");',
        'const url = "https://example.com//three";',
      ].join("\n"),
      "game.tsx": 'import * as THREE from "three";\nexport default THREE;\n',
    });
    expect(findViolations(src, ["root.tsx"])).toEqual([]);
  });
});
