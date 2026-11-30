# Runtime & Harness Feasibility Report (`e2e_exp_runtime`)

## 1. Python, Playwright & Headless Chrome Verification
- **Python**: `Python 3.12.16`
- **Playwright**: `playwright 1.65.2` (`playwright.sync_api` available and working)
- **Pytest**: **Not installed** — `tests/e2e/run_e2e.py` must be a standalone runner using Python stdlib + `playwright.sync_api` (zero third-party test-runner dependencies).
- **Browser binary**: `/usr/bin/google-chrome` (`Google Chrome 158.0.8127.36`, `HeadlessChrome/158.0.0.0`).
- **Launch verification**: Launching via:
  ```python
  browser = p.chromium.launch(
      executable_path="/usr/bin/google-chrome",
      headless=True,
      args=["--no-sandbox"],
  )
  ```
  succeeded cleanly (~1–2s startup).
- **Live smoke check against baseline `index.html`** over `http://127.0.0.1:<ephemeral_port>/index.html` (`1280×800`):
  - `webgl_ok`: `True` (Three.js r128 renders cleanly without extra SwiftShader flags)
  - `crypto_subtle_ok`: `True` (`127.0.0.1` is a Chromium Secure Context, so Web Crypto `crypto.subtle` works for ECDSA P-256 license verification and SHA-256 Verified digests)
  - `#hudTj`: `126.3 °C` (studio initializes and solves immediately)
  - `total_requests`: `9`, `external_requests`: `[]`
  - `page_errors`: `[]`
  - `csp_violations`: `[]`
  - `console` errors: `[]`
  - `console` warnings: 4 benign Chromium WebGL performance warnings (`[.WebGL-...]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels`). **Important**: E2E assertions should fail on `console` `error` messages, not `warning` messages.

## 2. Node Version & Existing Unit Test Baseline
- **Node**: `v22.23.5` (native `globalThis.crypto.subtle` verified `true` — supports async ECDSA P-256 and SHA-256 in UMD modules and `tools/keygen.js` with zero dependencies).
- **Baseline command**: `node tests/run-tests.js` in `/home/antigravity/Kayers523-alt/solidsay`
  - **Exit code**: `0`
  - **Result**: `51 passed, 0 failed` (across `electrical.test.js`, `exporters.test.js`, `presets.test.js`, `thermal-solver.test.js`).

## 3. Existing Test Discovery & `tests/e2e/` Isolation
- Inspected `tests/run-tests.js` (12 lines) and `tests/harness.js` (15 lines):
  - `tests/run-tests.js` line 7:
    ```js
    fs.readdirSync(__dirname).filter(function (f) { return /\.test\.js$/.test(f); }).sort().forEach(function (f) {
      require(path.join(__dirname, f));
    });
    ```
  - Discovery is **non-recursive** over direct children of `tests/` and strictly matches `/\.test\.js$/`.
  - Therefore, a subdirectory `tests/e2e/` (containing `.py`, `.js`, helper fixtures, etc.) will **never** be discovered or executed by `node tests/run-tests.js`.
  - Note: `tests/harness.js` is purely synchronous (`try { fn(); ... }`), so async browser/Node tests belong in `tests/e2e/` rather than being mixed into `tests/harness.js`.

## 4. Recommended Zero-Flake Architecture for `tests/e2e/run_e2e.py`

### A. Ephemeral-Port Static HTTP Server
Run `http.server.ThreadingHTTPServer` in a daemon thread bound to `("127.0.0.1", 0)`:
```python
class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # suppress noisy access logs

class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

handler = functools.partial(QuietStaticHandler, directory=str(REPO_ROOT))
server = ReusableThreadingHTTPServer(("127.0.0.1", 0), handler)
port = server.server_address[1]
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
```
- Wrap the test run in `try ... finally: server.shutdown(); server.server_close()`.
- Why `127.0.0.1` + port `0`:
  - Zero port conflicts across parallel runs or lingering sockets.
  - Avoids IPv6 `::1` vs `127.0.0.1` `localhost` resolution flakes.
  - Treated as a Secure Context in Chrome so `window.crypto.subtle` is enabled.

### B. Playwright Telemetry: Console Errors, `pageerror`, CSP Violations, External Network Requests
Attach listeners on every new `Page` (prefer a fresh `browser.new_context(viewport=..., accept_downloads=True)` per test group to isolate `localStorage` and downloads):
1. **CSP violations**: Register `page.add_init_script(...)` **before** `page.goto(...)`:
   ```js
   window.__cspViolations = [];
   document.addEventListener("securitypolicyviolation", (e) => {
     window.__cspViolations.push({
       violatedDirective: e.violatedDirective,
       effectiveDirective: e.effectiveDirective,
       blockedURI: e.blockedURI,
       sourceFile: e.sourceFile,
     });
   });
   ```
   Read `page.evaluate("window.__cspViolations")` after interactions and assert empty. Also treat any console `error` containing `"Content Security Policy"` as a CSP violation.
2. **Console errors**: `page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)`. Ignore `warning` (such as Chromium's benign WebGL `ReadPixels` performance warning).
3. **Uncaught exceptions**: `page.on("pageerror", lambda err: page_errors.append(str(err)))`.
4. **Zero external network requests**: `page.on("request", ...)` checking every `req.url` starts with `f"http://127.0.0.1:{port}/"`, `"data:"`, or `"blob:"`. Any other scheme/origin (`http://`, `https://` to external hosts) is recorded as an external-request violation.
   - For outbound Stripe/partner/sponsor links, verify `<a href="..." target="_blank" rel="noopener noreferrer">` DOM attributes directly without clicking through to external hosts.
5. **Downloads**: With `accept_downloads=True`, wrap export button clicks in `with page.expect_download() as dl_info:` and read `dl_info.value.path()` to inspect `.step`, `.zip`, `.pdf`, `.json`, `.txt` payloads directly.

### C. Node Subprocess Checks for UMD Modules & `tools/keygen.js`
- **UMD module checks**: Run `subprocess.run(["node", "-e", script], cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=30)` using an async IIFE:
  ```js
  (async () => {
    const mod = require("./license.js");
    // ... assertions / data extraction ...
    console.log(JSON.stringify(result));
  })().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
  ```
  Parse `proc.stdout` via `json.loads(...)` after asserting `proc.returncode == 0`.
- **`tools/keygen.js` CLI checks**: Invoke `subprocess.run(["node", "tools/keygen.js", ...], cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=30)` with any generated keypair/output files placed inside `tempfile.TemporaryDirectory()` so the repository working tree is never mutated.
