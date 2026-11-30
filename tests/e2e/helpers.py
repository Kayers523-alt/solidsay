#!/usr/bin/env python3
"""Shared E2E test infrastructure for SolidSay Monetization.

Provides:
- StaticRepoServer: ephemeral-port ThreadingHTTPServer serving REPO_ROOT on 127.0.0.1
- BrowserSession: headless /usr/bin/google-chrome via playwright.sync_api
- PageGuard & open_guarded_page: enforces zero pageerror, zero console.error,
  zero CSP violations, and zero external network requests
- Node UMD & CLI runners (run_node_json, run_cli)
- TestCase / TestRegistry / TestContext primitives
"""

from __future__ import annotations

import contextlib
import dataclasses
import functools
import http.server
import json
import os
import re
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple

from playwright.sync_api import Browser, BrowserContext, Page, sync_playwright

REPO_ROOT: Path = Path(__file__).resolve().parents[2]
CHROME_PATH: str = "/usr/bin/google-chrome"
JSON_SENTINEL: str = "__SS_E2E_JSON__:"

CSP_INIT_SCRIPT: str = """
(() => {
  window.__ss_csp_violations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__ss_csp_violations.push({
      violatedDirective: e.violatedDirective || "",
      effectiveDirective: e.effectiveDirective || "",
      blockedURI: e.blockedURI || "",
      sourceFile: e.sourceFile || "",
    });
  });
})();
"""


class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Static file handler that suppresses access log noise."""

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class StaticRepoServer:
    """In-process static HTTP server bound to 127.0.0.1:<ephemeral>."""

    def __init__(self, root_dir: Path = REPO_ROOT) -> None:
        self.root_dir = Path(root_dir)
        self._server: Optional[ReusableThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self.port: int = 0
        self.base_url: str = ""

    def start(self) -> "StaticRepoServer":
        handler = functools.partial(QuietStaticHandler, directory=str(self.root_dir))
        self._server = ReusableThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.port = int(self._server.server_address[1])
        self.base_url = f"http://127.0.0.1:{self.port}"
        self._thread = threading.Thread(
            target=self._server.serve_forever,
            name="solidsay-e2e-http",
            daemon=True,
        )
        self._thread.start()
        return self

    def stop(self) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
            finally:
                self._server.server_close()
                self._server = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None

    def __enter__(self) -> "StaticRepoServer":
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


class BrowserSession:
    """Manages a single headless Google Chrome instance for Playwright tests."""

    def __init__(self, executable_path: str = CHROME_PATH) -> None:
        self.executable_path = executable_path
        self._pw_cm: Any = None
        self._pw: Any = None
        self.browser: Optional[Browser] = None

    def start(self) -> Browser:
        if not os.path.exists(self.executable_path):
            raise RuntimeError(f"Chrome executable not found at {self.executable_path}")
        self._pw_cm = sync_playwright()
        self._pw = self._pw_cm.start()
        self.browser = self._pw.chromium.launch(
            executable_path=self.executable_path,
            headless=True,
            args=["--no-sandbox"],
        )
        return self.browser

    def stop(self) -> None:
        if self.browser is not None:
            try:
                self.browser.close()
            finally:
                self.browser = None
        if self._pw is not None:
            try:
                self._pw.stop()
            finally:
                self._pw = None
                self._pw_cm = None

    def __enter__(self) -> Browser:
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


class PageGuard:
    """Collects runtime errors, CSP violations, and non-local network requests."""

    def __init__(self, page: Page) -> None:
        self.page = page
        self.page_errors: List[str] = []
        self.console_errors: List[str] = []
        self.external_requests: List[str] = []

        page.on("pageerror", self._on_pageerror)
        page.on("console", self._on_console)
        page.on("request", self._on_request)

    def _on_pageerror(self, err: Any) -> None:
        self.page_errors.append(str(err))

    def _on_console(self, msg: Any) -> None:
        if msg.type != "error":
            return
        text = msg.text or ""
        if "GPU stall due to ReadPixels" in text:
            return
        self.console_errors.append(text)

    def _on_request(self, req: Any) -> None:
        url = req.url or ""
        if (
            url.startswith("http://127.0.0.1:")
            or url.startswith("http://127.0.0.1/")
            or url.startswith("data:")
            or url.startswith("blob:")
            or url.startswith("about:")
        ):
            return
        self.external_requests.append(url)

    def get_csp_violations(self) -> List[Dict[str, Any]]:
        try:
            res = self.page.evaluate("() => window.__ss_csp_violations || []")
            return list(res) if isinstance(res, list) else []
        except Exception:
            return []

    def assert_clean(self, context_label: str = "") -> None:
        prefix = f"[{context_label}] " if context_label else ""
        csp_events = self.get_csp_violations()
        csp_console = [m for m in self.console_errors if "Content Security Policy" in m]

        problems: List[str] = []
        if self.page_errors:
            problems.append(f"pageerror({len(self.page_errors)}): {self.page_errors[:3]}")
        if self.console_errors:
            problems.append(f"console.error({len(self.console_errors)}): {self.console_errors[:3]}")
        if csp_events or csp_console:
            problems.append(f"CSP violations: {csp_events[:3] or csp_console[:3]}")
        if self.external_requests:
            problems.append(f"external network requests({len(self.external_requests)}): {self.external_requests[:5]}")

        if problems:
            raise AssertionError(prefix + "; ".join(problems))


@contextlib.contextmanager
def open_guarded_page(
    browser: Browser,
    url: str,
    viewport: Tuple[int, int] = (1280, 800),
    init_script: Optional[str] = None,
    wait_until: str = "load",
    timeout: int = 30000,
    expect_ok_status: bool = True,
) -> Iterator[Tuple[Page, PageGuard]]:
    """Open a fresh isolated browser context & guarded page, closing cleanly on exit."""
    width, height = viewport
    context: BrowserContext = browser.new_context(
        viewport={"width": width, "height": height},
        accept_downloads=True,
    )
    try:
        context.add_init_script(CSP_INIT_SCRIPT)
        if init_script:
            context.add_init_script(init_script)
        page = context.new_page()
        page.set_default_timeout(timeout)
        guard = PageGuard(page)
        resp = page.goto(url, wait_until=wait_until, timeout=timeout)
        if expect_ok_status:
            if resp is None:
                raise AssertionError(f"Navigation to {url} returned no HTTP response")
            if resp.status >= 400:
                raise AssertionError(f"GET {url} returned HTTP {resp.status}")
        yield page, guard
    finally:
        context.close()


def assert_no_horizontal_overflow(page: Page, tolerance_px: int = 1) -> None:
    """Assert document.documentElement.scrollWidth <= window.innerWidth + tolerance_px."""
    dims = page.evaluate(
        "() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })"
    )
    sw = int(dims["scrollWidth"])
    iw = int(dims["innerWidth"])
    if sw > iw + tolerance_px:
        raise AssertionError(
            f"Horizontal overflow detected: scrollWidth={sw}px > innerWidth={iw}px (tolerance={tolerance_px}px)"
        )


def assert_strict_csp(page: Page, label: str = "") -> str:
    """Verify strict CSP meta tag contains connect-src 'self', object-src 'none', form-action 'self'."""
    csp = page.evaluate(
        """() => {
          const m = document.querySelector("meta[http-equiv='Content-Security-Policy']");
          return m ? (m.getAttribute("content") || "") : null;
        }"""
    )
    prefix = f"[{label}] " if label else ""
    if not csp:
        raise AssertionError(f"{prefix}Missing <meta http-equiv='Content-Security-Policy'> tag")
    for directive in ("connect-src 'self'", "object-src 'none'", "form-action 'self'"):
        if directive not in csp:
            raise AssertionError(f"{prefix}CSP missing required directive {directive!r}; got: {csp!r}")
    return csp


def require_file_exists(rel_path: str) -> Path:
    """Assert that a repo-relative file exists before running tests against it."""
    path = REPO_ROOT / rel_path
    if not path.is_file():
        raise AssertionError(f"Required file not found: {rel_path}")
    return path


def run_node_json(js_body: str, timeout: int = 30) -> Any:
    """Execute an async JS body in Node.js (cwd=REPO_ROOT) and parse its returned JSON."""
    wrapper = (
        "(async () => {\n"
        f"{js_body}\n"
        "})().then((res) => {\n"
        f"  process.stdout.write('\\n{JSON_SENTINEL}' + JSON.stringify(res === undefined ? null : res) + '\\n');\n"
        "}).catch((err) => {\n"
        "  const msg = err && err.stack ? err.stack : String(err);\n"
        "  process.stderr.write(msg + '\\n');\n"
        "  process.exit(1);\n"
        "});\n"
    )
    proc = subprocess.run(
        ["node", "-e", wrapper],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        err_text = (proc.stderr or proc.stdout or "").strip()
        first_lines = "\n".join(err_text.splitlines()[:6])
        raise AssertionError(f"Node script failed (exit {proc.returncode}): {first_lines}")

    idx = proc.stdout.rfind(JSON_SENTINEL)
    if idx == -1:
        raise AssertionError(f"Node script did not emit JSON sentinel. stdout={proc.stdout[:300]!r}")
    payload = proc.stdout[idx + len(JSON_SENTINEL):].strip()
    try:
        return json.loads(payload)
    except json.JSONDecodeError as exc:
        raise AssertionError(f"Invalid JSON from Node script: {exc}; raw={payload[:300]!r}") from exc


def run_cli(
    args: List[str],
    timeout: int = 30,
    cwd: Optional[Path] = None,
) -> Tuple[int, str, str]:
    """Run `node <args...>` and return (returncode, stdout, stderr)."""
    proc = subprocess.run(
        ["node", *args],
        cwd=str(cwd or REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    return proc.returncode, proc.stdout, proc.stderr


def make_mock_storage_js() -> str:
    """Reusable JS snippet creating an in-memory localStorage-compatible mock."""
    return """
    function makeMockStorage(initial) {
      const store = Object.assign({}, initial || {});
      return {
        getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        setItem(k, v) { store[k] = String(v); },
        removeItem(k) { delete store[k]; },
        clear() { Object.keys(store).forEach((k) => delete store[k]); },
        _dump() { return Object.assign({}, store); },
      };
    }
    """


def run_keygen_roundtrip(
    tmp_dir: Path,
    tier: str = "pro",
    org: str = "Acme Hardware",
    seats: int = 5,
    extra_args: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Opaque-box CLI round-trip for tools/keygen.js (init -> sign -> verify) in tmp_dir.

    Inspects `--help` if needed to adapt to documented flag names without reading source.
    """
    require_file_exists("tools/keygen.js")
    rc_help, out_help, err_help = run_cli(["tools/keygen.js", "--help"])
    help_text = (out_help + "\n" + err_help)

    # Determine init invocation
    init_candidates = [
        ["tools/keygen.js", "--init-keys", "--out-dir", str(tmp_dir)],
        ["tools/keygen.js", "--init-keys", "--out", str(tmp_dir)],
        ["tools/keygen.js", "--init-keys", "--dir", str(tmp_dir)],
        ["tools/keygen.js", "--init-keys", str(tmp_dir)],
        ["tools/keygen.js", "init", "--out-dir", str(tmp_dir)],
        ["tools/keygen.js", "init", "--out", str(tmp_dir)],
        ["tools/keygen.js", "init", "--dir", str(tmp_dir)],
        ["tools/keygen.js", "init", str(tmp_dir)],
    ]
    init_ok = False
    last_init_err = ""
    for cmd in init_candidates:
        rc, out, err = run_cli(cmd)
        if rc == 0 and any(tmp_dir.iterdir()):
            init_ok = True
            break
        last_init_err = f"cmd={cmd} rc={rc} out={out[:150]} err={err[:150]}"
    if not init_ok:
        raise AssertionError(f"tools/keygen.js init failed in temp dir: {last_init_err} | help={help_text[:200]}")

    # Locate generated private/public key files
    files = list(tmp_dir.rglob("*.json")) + list(tmp_dir.rglob("*.pem")) + list(tmp_dir.rglob("*.jwk"))
    priv_file = next((f for f in files if "priv" in f.name.lower()), None)
    pub_file = next((f for f in files if "pub" in f.name.lower()), None)
    if priv_file is None:
        raise AssertionError(f"tools/keygen.js init did not produce a private key file in {tmp_dir}; found {[f.name for f in files]}")

    # Sign key
    sign_candidates: List[List[str]] = []
    for verb in ("--sign", "sign"):
        for priv_flag in ("--private", "--private-key", "--key", "--priv"):
            sign_candidates.append(
                ["tools/keygen.js", verb, priv_flag, str(priv_file), "--tier", tier, "--org", org, "--seats", str(seats), *(extra_args or [])]
            )
        sign_candidates.append(
            ["tools/keygen.js", verb, "--dir", str(tmp_dir), "--tier", tier, "--org", org, "--seats", str(seats), *(extra_args or [])]
        )
    signed_key = ""
    last_sign_err = ""
    for cmd in sign_candidates:
        rc, out, err = run_cli(cmd)
        if rc == 0:
            m = re.search(r"SSAY-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", out)
            if m:
                signed_key = m.group(0)
                break
        last_sign_err = f"cmd={cmd} rc={rc} out={out[:150]} err={err[:150]}"
    if not signed_key:
        raise AssertionError(f"tools/keygen.js sign did not output an SSAY-... key: {last_sign_err}")

    # Verify key
    verify_candidates: List[List[str]] = []
    if pub_file is not None:
        for verb in ("--verify", "verify"):
            for pub_flag in ("--public", "--public-key", "--pub"):
                verify_candidates.append(["tools/keygen.js", verb, signed_key, pub_flag, str(pub_file)])
                verify_candidates.append(["tools/keygen.js", verb, "--key", signed_key, pub_flag, str(pub_file)])
    for verb in ("--verify", "verify"):
        verify_candidates.append(["tools/keygen.js", verb, signed_key, "--dir", str(tmp_dir)])
        verify_candidates.append(["tools/keygen.js", verb, signed_key])
    verify_ok = False
    verify_out = ""
    last_ver_err = ""
    for cmd in verify_candidates:
        rc, out, err = run_cli(cmd)
        if rc == 0 and ("valid" in out.lower() or "ok" in out.lower() or tier in out.lower()):
            verify_ok = True
            verify_out = out
            break
        last_ver_err = f"cmd={cmd} rc={rc} out={out[:150]} err={err[:150]}"
    if not verify_ok:
        raise AssertionError(f"tools/keygen.js verify failed: {last_ver_err}")

    return {
        "signed_key": signed_key,
        "priv_file": str(priv_file),
        "pub_file": str(pub_file) if pub_file else None,
        "verify_out": verify_out,
    }


@dataclasses.dataclass
class TestContext:
    base_url: str
    browser: Browser


@dataclasses.dataclass
class TestCase:
    id: str
    tier: int
    area: str
    description: str
    fn: Callable[[TestContext], None]


class TestRegistry:
    """Collects test cases for a tier with decorator syntax."""

    def __init__(self, tier: int) -> None:
        self.tier = tier
        self.cases: List[TestCase] = []

    def test(self, test_id: str, area: str, description: str) -> Callable[[Callable[[TestContext], None]], Callable[[TestContext], None]]:
        def decorator(fn: Callable[[TestContext], None]) -> Callable[[TestContext], None]:
            self.cases.append(TestCase(id=test_id, tier=self.tier, area=area, description=description, fn=fn))
            return fn
        return decorator


def format_failure(exc: BaseException) -> str:
    """Format an exception concisely for runner output."""
    msg = str(exc).strip()
    if not msg:
        msg = repr(exc)
    msg = " ".join(msg.splitlines())
    if len(msg) > 260:
        msg = msg[:257] + "..."
    return f"{type(exc).__name__}: {msg}"


def now_ms() -> float:
    return time.perf_counter() * 1000.0
