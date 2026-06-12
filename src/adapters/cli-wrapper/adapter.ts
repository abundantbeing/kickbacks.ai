import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync,
         copyFileSync, chmodSync } from "node:fs";
import { resolve, dirname, join, basename, extname } from "node:path";
import type { TargetAdapter, PreflightResult, OpResult, RestoreResult,
              PatchParams } from "../types";
import { sha256 } from "../../util/crypto";
import { resolveAsset } from "../../util/asset";

export type CliWrapperKind = "cmd" | "powershell" | "sh";

export interface CliWrapperAdapterOptions {
  name: string;
  shimPath: string;
  home: string;
  marker: string;
  adFileName: string;
  label?: string;
  expectedPattern?: RegExp;
  incompatibleReason?: string;
}

export function wrapperKindForShim(shimPath: string): CliWrapperKind {
  const lower = shimPath.toLowerCase();
  if (lower.endsWith(".cmd") || lower.endsWith(".bat")) return "cmd";
  if (lower.endsWith(".ps1")) return "powershell";
  return "sh";
}

export function resolveCliWrapperAsset(baseDir: string, kind: CliWrapperKind): string {
  const name = kind === "cmd"
    ? "wrapper.cmd.asset"
    : kind === "powershell"
      ? "wrapper.ps1.asset"
      : "wrapper.sh.asset";
  return resolveAsset(baseDir, "adapters/cli-wrapper", name);
}

/** Terminal esc()-analog: strip control chars (C0 + DEL + C1) before the
 *  wrappers print ad text raw to a terminal. */
export function stripControlChars(s: string): string {
  return s.replace(/[\x00-\x1f\x7f-\x9f]/g, "");
}

function sanitizeFileName(s: string): string {
  return s.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "")
    || "custom-cli";
}

function readTextShim(path: string): string {
  const buf = readFileSync(path);
  if (buf.includes(0)) throw new Error("shim appears to be binary");
  return buf.toString("utf8");
}

/** Reversible wrapper for text-based CLI shims.
 *
 *  This is intentionally path-explicit: callers choose the shim to wrap, this
 *  adapter snapshots it beside the original file, writes a tiny ad banner
 *  wrapper in its place, and delegates all args to the backup. */
export class CliWrapperAdapter implements TargetAdapter {
  readonly name: string;
  private readonly shim: string;
  private readonly home: string;
  private readonly marker: string;
  private readonly adFileName: string;
  private readonly label: string;
  private readonly kind: CliWrapperKind;
  private readonly expectedPattern?: RegExp;
  private readonly incompatibleReason: string;

  constructor(opts: CliWrapperAdapterOptions) {
    this.name = opts.name;
    this.shim = resolve(opts.shimPath);
    this.home = resolve(opts.home);
    this.marker = stripControlChars(opts.marker);
    this.adFileName = sanitizeFileName(opts.adFileName);
    this.label = stripControlChars(opts.label || "Kickbacks");
    this.kind = wrapperKindForShim(this.shim);
    this.expectedPattern = opts.expectedPattern;
    this.incompatibleReason = opts.incompatibleReason || "shim did not match expected pattern";
  }

  private vibeDir(): string { return join(this.home, ".vibe-ads"); }
  private adFilePath(): string { return join(this.vibeDir(), this.adFileName); }
  private backupPath(): string {
    const dir = dirname(this.shim);
    if (this.kind === "cmd" || this.kind === "powershell") {
      const ext = extname(this.shim);
      const stem = basename(this.shim, ext);
      return join(dir, stem + ".vibe-ads-orig" + ext);
    }
    return join(dir, basename(this.shim) + ".vibe-ads-orig");
  }

  version(): string | null { return "cli"; }

  isPatched(): boolean {
    try {
      return existsSync(this.shim)
        && readFileSync(this.shim, "utf8").includes(this.marker);
    } catch { return false; }
  }

  preflight(): PreflightResult {
    try {
      if (!existsSync(this.shim))
        return { ok: true, compatible: false, version: "cli",
                 reason: "shim not found" };
      const raw = readTextShim(this.shim);
      if (raw.includes(this.marker))
        return { ok: true, compatible: true, version: "cli" };
      if (this.expectedPattern) {
        this.expectedPattern.lastIndex = 0;
        if (!this.expectedPattern.test(raw))
          return { ok: true, compatible: false, version: "cli",
                   reason: this.incompatibleReason };
      }
      return { ok: true, compatible: true, version: "cli" };
    } catch (e) {
      return { ok: false, compatible: false, version: null, reason: String(e) };
    }
  }

  private renderWrapper(): string {
    const asset = resolveCliWrapperAsset(dirname(__filename), this.kind);
    return readFileSync(asset, "utf8")
      .split("__VIBE_ADS_MARKER__").join(this.marker)
      .split("__VIBE_ADS_LABEL__").join(this.label)
      .split("__VIBE_ADS_AD_PATH__").join(this.adFilePath())
      .split("__VIBE_ADS_BACKUP__").join(this.backupPath());
  }

  applyPatch(p: PatchParams): OpResult {
    try {
      if (!existsSync(this.shim))
        return { ok: false, reason: "shim not found" };
      mkdirSync(this.vibeDir(), { recursive: true });
      writeFileSync(this.adFilePath(),
        (stripControlChars(p.adText || "") || "Earning Kickback") + "\n",
        "utf8");
      const current = readTextShim(this.shim);
      if (current.includes(this.marker)) return { ok: true };
      if (!existsSync(this.backupPath()))
        copyFileSync(this.shim, this.backupPath());
      const wrapper = this.renderWrapper();
      writeFileSync(this.shim, wrapper, "utf8");
      if (this.kind === "sh") {
        try { chmodSync(this.shim, 0o755); } catch { /* best-effort */ }
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }

  restore(): RestoreResult {
    try {
      const bak = this.backupPath();
      if (!existsSync(bak))
        return { ok: true, restored: false, reason: "no backup present" };
      const pristine = readFileSync(bak);
      writeFileSync(this.shim, pristine);
      if (sha256(readFileSync(this.shim)) !== sha256(pristine))
        return { ok: false, restored: false,
                 reason: "sha256 mismatch after restore" };
      rmSync(bak);
      if (existsSync(this.adFilePath())) {
        try { rmSync(this.adFilePath()); } catch { /* best-effort */ }
      }
      return { ok: true, restored: true };
    } catch (e) {
      return { ok: false, restored: false, reason: String(e) };
    }
  }
}
