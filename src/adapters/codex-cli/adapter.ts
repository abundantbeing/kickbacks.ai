import { resolveCliWrapperAsset, CliWrapperAdapter }
  from "../cli-wrapper/adapter";

const MARKER = "VIBE-ADS-CODEX-CLI";
const AD_FILE_NAME = "codex-cli-ad.txt";
const CODEX_SHIM_RE = /@openai[\/\\]codex|codex\.js/;

/** Back-compat helper used by the existing tests. */
export function resolveWrapperAsset(baseDir: string, isWin: boolean): string {
  return resolveCliWrapperAsset(baseDir, isWin ? "cmd" : "sh");
}

/** Wraps the npm-installed `codex` CLI shim with a small script that prints
 *  a one-line ad banner above the real codex invocation. Reversible: the
 *  pristine shim is copied to `<stem>.vibe-ads-orig<ext>` alongside it.
 *
 *  Codex CLI has no documented hook surface, so a shim wrapper is the only
 *  injection path that does not require an open-source binary rewrite. The
 *  banner is a startup print, not a live spinner verb. */
export class CodexCliWrapperAdapter extends CliWrapperAdapter {
  constructor(shimPath: string, home: string) {
    super({
      name: "codex-cli-wrapper",
      shimPath,
      home,
      marker: MARKER,
      adFileName: AD_FILE_NAME,
      label: "Codex CLI",
      expectedPattern: CODEX_SHIM_RE,
      incompatibleReason: "shim doesn't look like @openai/codex",
    });
  }
}
