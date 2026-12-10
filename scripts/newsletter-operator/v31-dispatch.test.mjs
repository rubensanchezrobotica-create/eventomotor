import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { args, key, liveFixtureEnv, meta, prepared, render, summary } from "./v3-fixtures.mjs";
import { V31, dispatchAuthorization, dispatchScope } from "./v31-contract.mjs";
import { executeV3Campaign, parseV3Invocation } from "./v3-engine.mjs";

test("dispatch authorizes only the exact sealed campaign, counts, policy and audience fingerprint", () => {
  const v31Meta = { ...meta, workflowProtocol: V31 };
  const before = { ...summary(466), audienceDigest: "e".repeat(64) };
  const approval = dispatchAuthorization(v31Meta, before);
  assert.deepEqual(dispatchScope(v31Meta, approval), {
    eligibleCount: 466, nationalCount: 420, madridCount: 46, audienceDigest: before.audienceDigest,
  });
  for (const altered of [approval.replace(key, "agenda_motor_2099_12_10"),
    approval.replace(meta.identity.contentManifestDigest, "a".repeat(64)),
    approval.replace(":466:", ":0466:"), approval.replace(":420:", ":421:"),
    approval.replace(":newsletter-v3:", ":newsletter-v3.1:"), approval.slice(0, -1), approval + "\n",
    approval.replace(":466:420:46:", ":2001:1955:46:")]) {
    assert.throws(() => dispatchScope(v31Meta, altered), /dispatch_authorization_or_audience_changed|dispatch_audience_digest_missing/);
  }
  assert.throws(() => parseV3Invocation(JSON.stringify({ ...args, action: "dispatch", approval, before, meta })),
    /workflow_protocol_mismatch/);
});

test("dispatch never starts sending when the audited snapshot differs or the quota goes stale after prepare", async () => {
  const v31Meta = { ...meta, workflowProtocol: V31 };
  const before = { ...summary(466), audienceDigest: "e".repeat(64) };
  const frozen = { ...prepared(466), audienceDigest: before.audienceDigest };
  const frozenPreview = { ...before, ...frozen };
  const input = { ...args, action: "dispatch", before, approval: dispatchAuthorization(v31Meta, before) };
  for (const reason of ["frozen_snapshot_mismatch", "dispatch_quota_expired_after_prepare_no_retry"]) {
    let ms = 0, prepares = 0, audits = 0;
    await assert.rejects(executeV3Campaign({
      input, meta: v31Meta, env: liveFixtureEnv, render,
      clock: { now: () => ms },
      quota: async () => ({ status: "ready", intervalMs: 501, rateWindowMs: 1000 }),
      provider: { sendEmail() { assert.fail("provider invoked"); } },
      repo: {
        preview: async () => before,
        gmailProof: async () => ({ approved: true, messageId: "mock-receipt" }),
        prepare: async () => { prepares++; return frozenPreview; },
        audit: async () => {
          audits++;
          if (reason === "frozen_snapshot_mismatch") return { ...frozen, audienceDigest: "f".repeat(64) };
          ms += 60_001;
          return frozen;
        },
        startSend() { assert.fail("send started"); },
      },
    }), { message: reason });
    assert.deepEqual([prepares, audits], [1, 1]);
  }
});

test("Windows dispatch launcher keeps one live lock through its child and retains it on uncertainty", {
  skip: process.platform !== "win32",
}, async (t) => {
  const fakeProfile = await mkdtemp(join(tmpdir(), "newsletter-dispatch-fixture-"));
  t.after(() => rm(fakeProfile, { recursive: true, force: true }));
  const launcher = fileURLToPath(new URL("./operator.ps1", import.meta.url));
  const contract = new URL("./v31-contract.mjs", import.meta.url).href;
  const probe = `import assert from "node:assert/strict";
    import { assertDispatchLock } from ${JSON.stringify(contract)};
    assertDispatchLock(${JSON.stringify(key)}, process.env);
    assert.throws(() => assertDispatchLock(${JSON.stringify(key)}, {
      ...process.env, NEWSLETTER_V31_DISPATCH_LOCK: "0".repeat(32),
    }), /dispatch_launcher_lock_mismatch/);`;
  // Only fictional credentials encrypted to a temporary fake profile. Mock
  // the launcher's Node command: no transport, real vault, RPC or edition.
  const script = `
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $directory = Join-Path $env:USERPROFILE 'AppData\\Local\\EventoMotor\\NewsletterOperator'
    [void][IO.Directory]::CreateDirectory($directory)
    $secret = ConvertTo-SecureString 'fixture-not-a-credential' -AsPlainText -Force
    try { $cipher = ConvertFrom-SecureString $secret } finally { $secret.Dispose() }
    @{
      NEXT_PUBLIC_SUPABASE_URL = $cipher
      SUPABASE_SERVICE_ROLE_KEY = $cipher
      NEWSLETTER_RESEND_API_KEY = $cipher
    } | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $directory 'credentials.json')
    $lock = Join-Path $directory '${key}.lock'
    $global:mockInvocations = 0
    $global:mockError = $false
    function node {
      $global:mockInvocations++
      if ($args[1] -cne 'dispatch') { throw 'not_dispatch' }
      $probe = Start-Process -FilePath $env:FIXTURE_NODE -ArgumentList @('--import',$env:FIXTURE_PROBE,'--eval','0') -NoNewWindow -Wait -PassThru
      if ($probe.ExitCode -ne 0) { throw "witness_not_readable: $($probe.ExitCode)" }
      try {
        $duplicate = [IO.File]::Open($lock, [IO.FileMode]::CreateNew)
        $duplicate.Dispose()
        throw 'concurrent_lock_acquired'
      } catch [IO.IOException] {}
      $global:LASTEXITCODE = if ($global:mockError) { 1 } else { 0 }
    }
    & $env:FIXTURE_LAUNCHER -Action dispatch -Edition ${args.edition} -Date '${args.date}' -Approval 'fixture'
    if ($global:mockInvocations -ne 1 -or (Test-Path -LiteralPath $lock) -or $env:NEWSLETTER_V31_DISPATCH_LOCK) {
      throw 'success_lock_not_released_once'
    }
    $global:mockError = $true
    try {
      & $env:FIXTURE_LAUNCHER -Action dispatch -Edition ${args.edition} -Date '${args.date}' -Approval 'fixture'
      throw 'uncertainty_not_reported'
    } catch { if ($_.Exception.Message -cne 'newsletter_operator_stopped') { throw } }
    if ($global:mockInvocations -ne 2 -or -not (Test-Path -LiteralPath $lock) -or $env:NEWSLETTER_V31_DISPATCH_LOCK) {
      throw 'uncertain_lock_not_retained'
    }
    try {
      & $env:FIXTURE_LAUNCHER -Action dispatch -Edition ${args.edition} -Date '${args.date}' -Approval 'fixture'
      throw 'lock_did_not_block'
    } catch { if ($_.Exception.Message -cne 'newsletter_operation_lock_exists_stop_and_audit') { throw } }
    if ($global:mockInvocations -ne 2) { throw 'uncertain_dispatch_relaunched' }
    Write-Output 'MOCK_WINDOWS_DISPATCH_LOCK=PASS'
    exit 0
  `;
  const executable = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const result = spawnSync(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64")], {
    env: { SystemRoot: process.env.SystemRoot, Path: process.env.Path, TEMP: fakeProfile,
      USERPROFILE: fakeProfile, FIXTURE_LAUNCHER: launcher, FIXTURE_NODE: process.execPath,
      FIXTURE_PROBE: `data:text/javascript;base64,${Buffer.from(probe).toString("base64")}` },
    encoding: "utf8", windowsHide: true, timeout: 15_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /MOCK_WINDOWS_DISPATCH_LOCK=PASS/);
});
