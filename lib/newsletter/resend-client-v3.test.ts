import assert from "node:assert/strict";
import { test } from "node:test";

test("V3 Resend client makes one call and aborts unfinished 429 responses without retries", async () => {
  // Resolve the server module only in server context, like the operator.
  const script = `
    const { FetchNewsletterResendClient } = require("./lib/newsletter/resend-client.server.ts");
    const assert = require("node:assert/strict");
    (async () => {
      let calls = 0, signal;
      globalThis.fetch = async (url, opts) => {
        calls++;
        signal = opts.signal;
        assert.equal(url, "https://api.resend.com/emails");
        const body = JSON.parse(opts.body);
        assert.deepEqual(body.to, ["fixture@example.test"]);
        assert.equal(body.cc, undefined);
        assert.equal(body.bcc, undefined);
        return new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([0])); } }), { status: 429 });
      };
      const client = new FetchNewsletterResendClient({ apiKey: "fixture_resend_key_not_real", closeResponseOnExit: true });
      const result = await client.sendEmail({
        from: "fixture@example.test", to: ["fixture@example.test"], replyTo: "fixture@example.test",
        subject: "fixture", html: "<p>fixture</p>", text: "fixture", idempotencyKey: "fixture/1",
      });
      assert.deepEqual(result, { status: "provider_error", httpStatus: 429 });
      assert.equal(calls, 1);
      assert.equal(signal.aborted, true);
    })().catch((e) => { console.error(e.message); process.exitCode = 1; });
  `;
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", script],
    { encoding: "utf8", timeout: 5_000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
});
