import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configDir, configPath, readConfig } from "../src/config";

const REAL_HOME = process.env.HOME;
const REAL_UP = process.env.USERPROFILE;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kb-config-"));
  process.env.HOME = dir;
  process.env.USERPROFILE = dir;
});

afterEach(() => {
  if (REAL_HOME !== undefined) process.env.HOME = REAL_HOME;
  else delete process.env.HOME;
  if (REAL_UP !== undefined) process.env.USERPROFILE = REAL_UP;
  else delete process.env.USERPROFILE;
  rmSync(dir, { recursive: true, force: true });
});

describe("config", () => {
  it("parses explicit custom CLI wrappers and drops malformed entries", () => {
    mkdirSync(configDir(), { recursive: true });
    writeFileSync(configPath(), JSON.stringify({
      customCliWrappers: [
        { id: "hermes", shimPath: "C:/agents/hermes.ps1",
          expectedPattern: "@hermes/agent" },
        { id: "", shimPath: "C:/missing-id.ps1" },
        { id: "missing-path" },
        "nope",
      ],
    }), "utf8");

    expect(readConfig().customCliWrappers).toEqual([
      { id: "hermes", shimPath: "C:/agents/hermes.ps1",
        expectedPattern: "@hermes/agent" },
    ]);
  });
});
