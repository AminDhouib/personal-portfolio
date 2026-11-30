// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Nothing under src/ evaluates a string as code: no `new Function`, no `eval(`, and no import of
// `node:vm`. This is the repo-wide half of the guard that lived in no-player-code-on-server.test.ts
// beside Script Knight's sandbox, kept after that game was removed (T-22786) with the same scan
// scope (every non-test source file under src/) and the same patterns. There is no longer a
// sandbox folder to exempt, so nothing is exempt: a future feature that really needs to evaluate
// code must add its exception here, with a reason, in the same change.

const REAL_SRC = path.resolve(__dirname, "..");
const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const CODE_EVAL = /\bnew\s+Function\s*\(|(?<![.\w])eval\s*\(|["'](?:node:)?vm["']/;

function isTestFile(file: string): boolean {
  return file.split(path.sep).includes("__tests__") || /\.test\.[a-z]+$/.test(file);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      return entry === "node_modules" ? [] : sourceFiles(full);
    }
    return EXTENSIONS.includes(path.extname(entry)) && !isTestFile(full) ? [full] : [];
  });
}

/** Violations as readable strings, relative to the src root; empty when the tree is clean. */
function findViolations(srcRoot: string): string[] {
  const rel = (file: string): string => path.relative(srcRoot, file).split(path.sep).join("/");
  return sourceFiles(srcRoot)
    .filter((file) => CODE_EVAL.test(readFileSync(file, "utf8")))
    .map((file) => `${rel(file)} evaluates a string as code or imports node:vm`);
}

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree(entries: Record<string, string>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "eval-guard-"));
  temps.push(root);
  for (const [name, text] of Object.entries(entries)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return root;
}

describe("no string evaluation in src", () => {
  it("the real tree is clean", () => {
    expect(sourceFiles(path.join(REAL_SRC, "app")).length).toBeGreaterThan(0);
    expect(sourceFiles(path.join(REAL_SRC, "lib")).length).toBeGreaterThan(0);
    expect(sourceFiles(path.join(REAL_SRC, "components")).length).toBeGreaterThan(0);
    expect(findViolations(REAL_SRC)).toEqual([]);
  });

  it("flags eval, new Function and node:vm anywhere, with no exempt folder", () => {
    const root = tree({
      "components/game/anything/compile.ts": "export const f = new Function('return 1');\n",
      "lib/a.ts": "export const a = eval('1');\n",
      "lib/b.ts": "export const b = new Function('return 1');\n",
      "instrumentation.ts": 'import vm from "node:vm";\nexport default vm;\n',
      "lib/c.ts": 'import vm from "vm";\nexport default vm;\n',
    });
    expect(findViolations(root).sort()).toEqual([
      "components/game/anything/compile.ts evaluates a string as code or imports node:vm",
      "instrumentation.ts evaluates a string as code or imports node:vm",
      "lib/a.ts evaluates a string as code or imports node:vm",
      "lib/b.ts evaluates a string as code or imports node:vm",
      "lib/c.ts evaluates a string as code or imports node:vm",
    ]);
  });

  it("does not flag lookalikes or test files", () => {
    const root = tree({
      "lib/ok.ts": "export const medieval = (x: number) => x;\nexport const ok = obj.eval;\n",
      "lib/__tests__/t.ts": "export const a = eval('1');\n",
      "lib/x.test.ts": "export const a = eval('1');\n",
    });
    expect(findViolations(root)).toEqual([]);
  });
});
