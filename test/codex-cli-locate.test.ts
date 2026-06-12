import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { locateCliShimsOnPath, locateCodexCliShims }
  from "../src/activation/cliSync";

const REAL_PATH = process.env.PATH;
const REAL_APPDATA = process.env.APPDATA;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kb-codex-path-"));
});

afterEach(() => {
  if (REAL_PATH !== undefined) process.env.PATH = REAL_PATH;
  else delete process.env.PATH;
  if (REAL_APPDATA !== undefined) process.env.APPDATA = REAL_APPDATA;
  else delete process.env.APPDATA;
  rmSync(dir, { recursive: true, force: true });
});

describe("Codex CLI shim discovery", () => {
  it("uses the active PATH directory before static npm fallbacks", () => {
    const active = join(dir, "active");
    const later = join(dir, "later");
    mkdirSync(active, { recursive: true });
    mkdirSync(later, { recursive: true });

    if (process.platform === "win32") {
      const ps1 = join(active, "codex.ps1");
      const cmd = join(active, "codex.cmd");
      writeFileSync(ps1, "# @openai/codex\n");
      writeFileSync(cmd, "@echo off\r\n");
      writeFileSync(join(later, "codex.ps1"), "# later\n");
      process.env.PATH = [active, later].join(delimiter);
      expect(locateCliShimsOnPath("codex")).toEqual([ps1, cmd]);
      expect(locateCodexCliShims()).toEqual([ps1, cmd]);
    } else {
      const shim = join(active, "codex");
      writeFileSync(shim, "#!/usr/bin/env node\n");
      writeFileSync(join(later, "codex"), "#!/bin/sh\n");
      process.env.PATH = [active, later].join(delimiter);
      expect(locateCliShimsOnPath("codex")).toEqual([shim]);
      expect(locateCodexCliShims()).toEqual([shim]);
    }
  });
});
