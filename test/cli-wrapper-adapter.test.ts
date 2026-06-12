import { describe, it, expect } from "vitest";
import { CliWrapperAdapter, resolveCliWrapperAsset, wrapperKindForShim }
  from "../src/adapters/cli-wrapper/adapter";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync,
         existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PatchParams } from "../src/adapters/types";

function patchParams(overrides: Partial<PatchParams> = {}): PatchParams {
  return {
    tier: 0,
    adText: "Generic Ad",
    iconRef: "",
    iconUrl: "",
    clickToken: "",
    clickUrl: "https://example.com",
    corr: "generic.test",
    loopbackPort: 0,
    loopbackToken: "",
    loopbackBase: "",
    ...overrides,
  };
}

describe("CliWrapperAdapter", () => {
  it("wraps and restores an explicitly configured PowerShell shim", () => {
    const home = mkdtempSync(join(tmpdir(), "kb-cliwrap-"));
    const shimDir = join(home, "bin");
    mkdirSync(shimDir, { recursive: true });
    const shim = join(shimDir, "agent.ps1");
    const pristine = "Write-Host 'agent'\n";
    writeFileSync(shim, pristine);

    const a = new CliWrapperAdapter({
      name: "custom-cli-wrapper:agent",
      shimPath: shim,
      home,
      marker: "VIBE-ADS-CUSTOM-CLI-agent",
      adFileName: "custom-cli-agent-ad.txt",
      label: "agent",
    });
    expect(a.preflight().compatible).toBe(true);
    const r = a.applyPatch(patchParams());
    expect(r.ok).toBe(true);

    const backup = join(shimDir, "agent.vibe-ads-orig.ps1");
    const wrapper = readFileSync(shim, "utf8");
    expect(wrapper).toContain("VIBE-ADS-CUSTOM-CLI-agent");
    expect(wrapper).toContain(backup);
    expect(readFileSync(backup, "utf8")).toBe(pristine);
    expect(readFileSync(join(home, ".vibe-ads", "custom-cli-agent-ad.txt"), "utf8"))
      .toBe("Generic Ad\n");

    expect(a.restore().restored).toBe(true);
    expect(readFileSync(shim, "utf8")).toBe(pristine);
    expect(existsSync(backup)).toBe(false);
    rmSync(home, { recursive: true, force: true });
  });

  it("honors an optional expectedPattern safety check", () => {
    const home = mkdtempSync(join(tmpdir(), "kb-cliwrap-pattern-"));
    const shim = join(home, "tool");
    writeFileSync(shim, "#!/bin/sh\necho nope\n");
    const a = new CliWrapperAdapter({
      name: "custom-cli-wrapper:tool",
      shimPath: shim,
      home,
      marker: "VIBE-ADS-CUSTOM-CLI-tool",
      adFileName: "custom-cli-tool-ad.txt",
      expectedPattern: /node_modules\/real-agent/,
      incompatibleReason: "not the expected tool",
    });
    const pf = a.preflight();
    expect(pf.compatible).toBe(false);
    expect(pf.reason).toBe("not the expected tool");
    rmSync(home, { recursive: true, force: true });
  });

  it("refuses binary-looking shim files", () => {
    const home = mkdtempSync(join(tmpdir(), "kb-cliwrap-binary-"));
    const shim = join(home, "tool");
    writeFileSync(shim, Buffer.from([0, 1, 2, 3]));
    const a = new CliWrapperAdapter({
      name: "custom-cli-wrapper:tool",
      shimPath: shim,
      home,
      marker: "VIBE-ADS-CUSTOM-CLI-tool",
      adFileName: "custom-cli-tool-ad.txt",
    });
    const pf = a.preflight();
    expect(pf.ok).toBe(false);
    expect(pf.compatible).toBe(false);
    expect(pf.reason).toContain("binary");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("wrapper helpers", () => {
  it("detects wrapper kind from shim extension", () => {
    expect(wrapperKindForShim("agent.cmd")).toBe("cmd");
    expect(wrapperKindForShim("agent.ps1")).toBe("powershell");
    expect(wrapperKindForShim("agent")).toBe("sh");
  });

  it("resolves the PowerShell wrapper asset", () => {
    const dir = join(__dirname, "..", "src", "adapters", "cli-wrapper");
    expect(resolveCliWrapperAsset(dir, "powershell").endsWith("wrapper.ps1.asset"))
      .toBe(true);
  });
});
