# #!/usr/bin/env python3
# """
# Licence Desk - detailed smoke test for the deployed site, run in a real browser.

# SETUP (once):
#     python3 -m pip install playwright
#     python3 -m playwright install chromium

# RUN:
#     export OFFICER_USERNAME="<demo officer username>"
#     export OFFICER_PASSWORD="<demo officer password>"
#     python3 scripts/smoke_test.py
#     # useful options:
#     #   --base-url https://license-deck.vercel.app
#     #   --ai-url   https://license-deck-production.up.railway.app
#     #   --headed            watch the browser
#     #   --slowmo 300        slow every action down (ms) so you can follow it
#     #   --trace             also save a Playwright trace (see warning below)
#     #   --video             also record a video of each browser session

# WHAT YOU GET  (./smoke-test-results/<timestamp>/):
#     report.html      open this one. Every section lists each click/typing step with a screenshot
#                      before and after, the network calls made during that step (method, status, time,
#                      URL, start of the response), console errors, and an inventory of the buttons,
#                      links and fields found on the page.
#     report.json      the same data in machine-readable form (send this one for review)
#     report.md        a short summary
#     screenshots/     every screenshot

# SAFETY
#     - Read-only, with ONE exception: "Run AI checks" saves one AI event in an application's history.
#       It never approves, returns or rejects anything.
#     - The password is never written to the report. Cookie VALUES are never written (only their flags).
#       Response text is truncated and secret-looking values are masked.
#     - --trace and --video can contain cookies and typed text. Do NOT share those files publicly.

# Exit code is 1 if any check FAILED.
# """
# import argparse
# import getpass
# import html
# import json
# import os
# import re
# import sys
# import time
# from contextlib import contextmanager
# from datetime import datetime
# from pathlib import Path

# ALL_NAMES = [
#     "Kavita Patel", "Jignesh Desai", "Hetal Shah", "Mehul Mehta", "Pooja Solanki",
#     "Rakesh Chauhan", "Nirali Parmar", "Bhavesh Rana", "Dhara Joshi", "Kunal Trivedi",
#     "Sejal Gandhi", "Vishal Vyas", "Krupa Modi", "Tejas Bhatt", "Riddhi Thakkar",
#     "Harsh Kapadia", "Mansi Rathod", "Parth Dave", "Foram Vora", "Chirag Zaveri",
# ]
# # Applications expected in the officer queue on freshly seeded data
# QUEUE_NAMES = [
#     "Pooja Solanki", "Kavita Patel", "Rakesh Chauhan", "Jignesh Desai",
#     "Nirali Parmar", "Mehul Mehta", "Hetal Shah",
# ]
# GUJARATI = re.compile(r"[\u0A80-\u0AFF]")

# # Public demo applicant for the tracking page (sample data)
# TRACK_ID = "LD-KAVITA-PATEL-2001"
# TRACK_PHONE = "9000000001"
# TRACK_OTP = "123456"

# SECURITY_HEADERS = [
#     "strict-transport-security", "x-content-type-options", "x-frame-options",
#     "content-security-policy", "referrer-policy", "permissions-policy",
# ]
# STATIC_TYPES = {"script", "stylesheet", "image", "font", "media", "manifest", "other", "ping", "texttrack"}

# SECRET_JSON = re.compile(r'("(?:password|passwd|token|secret|session|authorization|cookie|otp|key)[^"]*"\s*:\s*)"[^"]*"', re.I)
# LONG_TOKEN = re.compile(r"\b[A-Za-z0-9_\-]{32,}\b")


# # ----------------------------------------------------------------------------- helpers (pure)
# def redact(text):
#     """Mask secret-looking values before anything is written to the report."""
#     text = SECRET_JSON.sub(r'\1"***"', text or "")
#     return LONG_TOKEN.sub("***", text)


# def snippet(text, n=160):
#     return re.sub(r"\s+", " ", text or "").strip()[:n]


# def slug(text, n=40):
#     return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")[:n] or "shot"


# def leaked_names(text):
#     return [n for n in ALL_NAMES if n in text]


# def short_path(url, base=""):
#     u = url.replace(base, "") if base else url
#     return u if len(u) <= 110 else u[:107] + "..."


# def analyze_cookies(cookies):
#     """Describe cookies by flags only (never values). Returns (rows, problems)."""
#     rows, problems = [], []
#     for c in cookies:
#         row = {
#             "name": c.get("name", "?"),
#             "domain": c.get("domain", ""),
#             "path": c.get("path", ""),
#             "httpOnly": bool(c.get("httpOnly")),
#             "secure": bool(c.get("secure")),
#             "sameSite": c.get("sameSite", "None"),
#             "expires": (datetime.fromtimestamp(c["expires"]).strftime("%Y-%m-%d %H:%M")
#                         if c.get("expires", -1) and c.get("expires", -1) > 0 else "session"),
#         }
#         rows.append(row)
#         if not row["httpOnly"]:
#             problems.append(f"cookie '{row['name']}' is readable by JavaScript (no HttpOnly)")
#         if not row["secure"]:
#             problems.append(f"cookie '{row['name']}' is not marked Secure")
#     return rows, problems


# def analyze_headers(headers):
#     h = {k.lower(): v for k, v in (headers or {}).items()}
#     return [{"header": k, "present": k in h, "value": snippet(h.get(k, ""), 90)} for k in SECURITY_HEADERS]


# # ----------------------------------------------------------------------------- recorder
# class Recorder:
#     def __init__(self, out_dir, base, args):
#         self.out = out_dir
#         self.shots_dir = out_dir / "screenshots"
#         self.shots_dir.mkdir(parents=True, exist_ok=True)
#         self.base = base
#         self.args = args
#         self.sections = []
#         self.sec = None
#         self.results = []
#         self.n_shots = 0
#         self.pending = {}
#         self.buffer = []
#         self.console = []
#         self.extra = {}  # cookies, headers, ai service, etc.

#     # ---- sections and results
#     @contextmanager
#     def section(self, title):
#         sec = {"title": title, "actions": [], "results": [], "t0": time.time(), "ms": 0}
#         self.sections.append(sec)
#         self.sec = sec
#         print(f"\n== {title}", flush=True)
#         try:
#             yield sec
#         except Exception as exc:  # noqa: BLE001
#             self.result(f"{title}: unexpected error", "FAIL", str(exc)[:220])
#         sec["ms"] = round((time.time() - sec["t0"]) * 1000)

#     def result(self, name, status, detail=""):
#         item = {"name": name, "status": status, "detail": detail}
#         (self.sec["results"] if self.sec else []).append(item)
#         self.results.append(item)
#         print(f"  [{status}] {name}" + (f" - {detail}" if detail else ""), flush=True)

#     # ---- browser watching
#     def watch(self, page, label=""):
#         page.on("request", self._on_request)
#         page.on("response", self._on_response)
#         page.on("requestfailed", self._on_failed)
#         page.on("console", lambda m: self.console.append(f"{m.type}: {snippet(m.text, 200)}")
#                 if m.type in ("error", "warning") else None)
#         page.on("pageerror", lambda e: self.console.append(f"pageerror: {snippet(str(e), 200)}"))

#     def _on_request(self, req):
#         self.pending[id(req)] = {"t": time.time(), "req": req, "method": req.method, "url": req.url,
#                                   "type": req.resource_type}

#     def _on_response(self, resp):
#         req = resp.request
#         rec = self.pending.pop(id(req), None) or {"t": time.time(), "method": req.method, "url": req.url,
#                                                    "type": req.resource_type}
#         rec["status"] = resp.status
#         rec["ms"] = round((time.time() - rec["t"]) * 1000)
#         try:
#             rec["ctype"] = resp.headers.get("content-type", "")
#             rec["size"] = resp.headers.get("content-length")
#         except Exception:
#             rec["ctype"], rec["size"] = "", None
#         rec["resp"] = resp
#         rec.pop("req", None)
#         self.buffer.append(rec)

#     def _on_failed(self, req):
#         rec = self.pending.pop(id(req), None) or {"t": time.time(), "method": req.method, "url": req.url,
#                                                    "type": req.resource_type}
#         rec["status"] = 0
#         rec["ms"] = round((time.time() - rec["t"]) * 1000)
#         try:
#             rec["failure"] = str(req.failure)
#         except Exception:
#             rec["failure"] = "failed"
#         rec.pop("req", None)
#         self.buffer.append(rec)

#     def collect_net(self):
#         """Turn the buffered network events into report rows."""
#         api, static_count, static_bytes = [], 0, 0
#         for rec in self.buffer:
#             typ = rec.get("type", "")
#             if typ in STATIC_TYPES and rec.get("status", 0) < 400 and rec.get("status", 0) != 0:
#                 static_count += 1
#                 try:
#                     static_bytes += int(rec.get("size") or 0)
#                 except ValueError:
#                     pass
#                 continue
#             row = {"method": rec.get("method"), "url": rec.get("url", ""), "type": typ,
#                    "status": rec.get("status"), "ms": rec.get("ms"), "size": rec.get("size"),
#                    "failure": rec.get("failure"), "body": ""}
#             resp = rec.get("resp")
#             ctype = rec.get("ctype", "")
#             if resp is not None and typ in ("fetch", "xhr", "document") and any(
#                     t in ctype for t in ("json", "text", "x-component")):
#                 try:
#                     row["body"] = redact(snippet(resp.text(), 300))
#                 except Exception:
#                     row["body"] = ""
#             api.append(row)
#         self.buffer = []
#         return {"calls": api, "static_count": static_count, "static_kb": round(static_bytes / 1024)}

#     def collect_console(self):
#         msgs, self.console = self.console[:], []
#         return msgs[:12]

#     # ---- screenshots, inventory
#     def shot(self, page, label, full=False):
#         self.n_shots += 1
#         name = f"{self.n_shots:03d}-{slug(label)}.jpg"
#         try:
#             page.screenshot(path=str(self.shots_dir / name), type="jpeg", quality=60, full_page=full)
#             return f"screenshots/{name}"
#         except Exception:
#             return None

#     def inventory(self, page):
#         js = """() => {
#           const vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
#           const txt = e => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 60);
#           const nav = performance.getEntriesByType('navigation')[0];
#           return {
#             title: document.title,
#             headings: [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(txt).slice(0, 15),
#             buttons: [...document.querySelectorAll('button,[role=button]')].filter(vis)
#                       .map(e => ({text: txt(e), disabled: !!e.disabled})).slice(0, 40),
#             links: [...document.querySelectorAll('a[href]')].filter(vis)
#                       .map(e => ({text: txt(e), href: e.getAttribute('href')})).slice(0, 40),
#             inputs: [...document.querySelectorAll('input,textarea,select')].filter(vis)
#                       .map(e => ({type: e.type || e.tagName.toLowerCase(),
#                                   name: e.name || e.id || '', placeholder: e.placeholder || ''})).slice(0, 20),
#             overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
#             timing: nav ? {ttfb_ms: Math.round(nav.responseStart), dom_ms: Math.round(nav.domContentLoadedEventEnd),
#                            load_ms: Math.round(nav.loadEventEnd)} : null
#           };
#         }"""
#         try:
#             return page.evaluate(js)
#         except Exception:
#             return None

#     # ---- the one place every click/typing/navigation goes through
#     def act(self, page, desc, fn, locator=None, settle_ms=8000):
#         entry = {"n": len(self.sec["actions"]) + 1, "desc": desc, "from": short_path(page.url, self.base),
#                  "before": None, "after": None, "error": None}
#         if locator is not None:
#             try:
#                 locator.first.evaluate("e => { e.style.outline = '3px solid #e11'; e.style.outlineOffset = '2px'; }")
#                 entry["before"] = self.shot(page, "before " + desc)
#             except Exception:
#                 pass
#         t0 = time.time()
#         try:
#             fn()
#         except Exception as exc:  # noqa: BLE001
#             entry["error"] = str(exc).splitlines()[0][:200]
#         settle(page, settle_ms)
#         entry["ms"] = round((time.time() - t0) * 1000)
#         entry["to"] = short_path(page.url, self.base)
#         entry["after"] = self.shot(page, "after " + desc)
#         entry["net"] = self.collect_net()
#         entry["console"] = self.collect_console()
#         entry["inventory"] = self.inventory(page) if self.args.inventory else None
#         self.sec["actions"].append(entry)
#         flag = "  !! " + entry["error"] if entry["error"] else ""
#         print(f"    {entry['n']:>2}. {desc} ({entry['ms']} ms, {len(entry['net']['calls'])} calls){flag}", flush=True)
#         return entry["error"] is None


# def settle(page, timeout=15000):
#     try:
#         page.wait_for_load_state("networkidle", timeout=timeout)
#     except Exception:
#         pass


# def body_text(page):
#     try:
#         return page.inner_text("body")
#     except Exception:
#         return ""


# def wait_until_loaded(page, seconds=40):
#     """Wait until 'Loading...' text/skeletons are gone. Returns seconds waited."""
#     t0 = time.time()
#     while time.time() - t0 < seconds:
#         text = body_text(page)
#         if "Loading" not in text and len(text) > 200:
#             break
#         time.sleep(1)
#     return round(time.time() - t0, 1)


# def fill_by_hint(page, hints, value):
#     inputs = page.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio])")
#     for i in range(inputs.count()):
#         el = inputs.nth(i)
#         try:
#             if not el.is_visible() or el.input_value() != "":
#                 continue
#             blob = " ".join((el.get_attribute(a) or "") for a in
#                             ("name", "id", "placeholder", "aria-label", "autocomplete")).lower()
#             if any(h in blob for h in hints):
#                 el.fill(value)
#                 return True
#         except Exception:
#             continue
#     return False


# def find_submit(page):
#     import re as _re
#     btn = page.locator("button[type=submit]")
#     if btn.count():
#         return btn
#     return page.get_by_role("button", name=_re.compile(r"sign in|log in|continue|submit|verify|track|view|next", _re.I))


# # ----------------------------------------------------------------------------- report rendering
# CSS = """
# body{font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f5f7fc;color:#14161f}
# header{background:#0b0b0f;color:#fff;padding:16px 24px;border-bottom:4px solid #1d4ed8}
# main{max-width:1180px;margin:0 auto;padding:20px}
# h2{margin:28px 0 8px} h3{margin:0 0 6px}
# .card{background:#fff;border:1px solid #d9e0f0;border-radius:10px;padding:14px 16px;margin:12px 0}
# .badge{display:inline-block;padding:1px 9px;border-radius:99px;font-weight:700;font-size:12px;color:#fff}
# .PASS{background:#15803d}.FAIL{background:#b91c1c}.WARN{background:#b45309}.INFO{background:#1d4ed8}.SKIP{background:#6b7280}
# table{border-collapse:collapse;width:100%;font-size:13px} td,th{border-top:1px solid #e3e8f4;padding:4px 8px;text-align:left;vertical-align:top}
# th{background:#eaf0ff;font-size:12px;text-transform:uppercase;letter-spacing:.3px}
# code{font:12px ui-monospace,Menlo,monospace;word-break:break-all}
# .shots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
# .shots figure{margin:0;max-width:340px} .shots img{width:100%;border:1px solid #cdd6ea;border-radius:6px}
# .shots figcaption{font-size:11px;color:#5a6072}
# .bad{color:#b91c1c;font-weight:600} .muted{color:#5a6072}
# details{margin:4px 0} summary{cursor:pointer;color:#1e3a8a}
# .action{border-top:2px solid #e3e8f4;margin-top:14px;padding-top:10px}
# """


# def esc(x):
#     return html.escape(str(x if x is not None else ""))


# def render_html(data):
#     out = [f"<!doctype html><meta charset=utf-8><title>Smoke test report</title><style>{CSS}</style>",
#            f"<header><h1 style='margin:0'>Licence Desk smoke test</h1>"
#            f"<div>{esc(data['base'])} &middot; {esc(data['run'])}</div></header><main>"]
#     c = data["counts"]
#     out.append("<div class=card><h3>Summary</h3>" + " ".join(
#         f"<span class='badge {k}'>{k} {c.get(k, 0)}</span>" for k in ("PASS", "WARN", "FAIL", "INFO", "SKIP")) +
#         f"<p class=muted>{data['n_calls']} API/page calls, {data['n_shots']} screenshots, "
#         f"{data['n_console']} console problems.</p>")
#     out.append("<table><tr><th>Result</th><th>Check</th><th>Detail</th></tr>")
#     for r in data["results"]:
#         out.append(f"<tr><td><span class='badge {r['status']}'>{r['status']}</span></td>"
#                    f"<td>{esc(r['name'])}</td><td>{esc(r['detail'])}</td></tr>")
#     out.append("</table></div>")

#     if data.get("slowest"):
#         out.append("<div class=card><h3>Slowest calls</h3><table><tr><th>ms</th><th>Status</th><th>Call</th></tr>")
#         for s in data["slowest"]:
#             out.append(f"<tr><td>{s['ms']}</td><td>{esc(s['status'])}</td><td><code>{esc(s['method'])} {esc(s['url'])}</code></td></tr>")
#         out.append("</table></div>")

#     for key, title in (("cookies", "Cookies (flags only, never values)"), ("headers", "Security headers on the home page"),
#                        ("ai_service", "AI service, called directly")):
#         rows = data["extra"].get(key)
#         if rows:
#             out.append(f"<div class=card><h3>{title}</h3><table><tr>" +
#                        "".join(f"<th>{esc(k)}</th>" for k in rows[0].keys()) + "</tr>")
#             for r in rows:
#                 out.append("<tr>" + "".join(f"<td>{esc(v)}</td>" for v in r.values()) + "</tr>")
#             out.append("</table></div>")

#     for sec in data["sections"]:
#         out.append(f"<h2>{esc(sec['title'])} <span class=muted style='font-size:13px'>({sec['ms']} ms)</span></h2><div class=card>")
#         for r in sec["results"]:
#             out.append(f"<div><span class='badge {r['status']}'>{r['status']}</span> <b>{esc(r['name'])}</b> "
#                        f"<span class=muted>{esc(r['detail'])}</span></div>")
#         for a in sec["actions"]:
#             err = f" <span class=bad>ERROR: {esc(a['error'])}</span>" if a.get("error") else ""
#             out.append(f"<div class=action><b>{a['n']}. {esc(a['desc'])}</b> <span class=muted>"
#                        f"{esc(a.get('from'))} &rarr; {esc(a.get('to'))} &middot; {a.get('ms')} ms</span>{err}")
#             shots = ""
#             for key, label in (("before", "before (clicked element outlined red)"), ("after", "after")):
#                 if a.get(key):
#                     shots += f"<figure><a href='{esc(a[key])}'><img loading=lazy src='{esc(a[key])}'></a><figcaption>{label}</figcaption></figure>"
#             if shots:
#                 out.append(f"<div class=shots>{shots}</div>")
#             net = a.get("net", {"calls": [], "static_count": 0, "static_kb": 0})
#             if net["calls"]:
#                 out.append("<table><tr><th>Method</th><th>Status</th><th>ms</th><th>Type</th><th>URL</th><th>Response starts with</th></tr>")
#                 for n in net["calls"]:
#                     bad = " class=bad" if (n.get("status") or 0) >= 400 or n.get("failure") else ""
#                     out.append(f"<tr><td>{esc(n['method'])}</td><td{bad}>{esc(n['status'] or n.get('failure'))}</td><td>{esc(n['ms'])}</td>"
#                                f"<td>{esc(n['type'])}</td><td><code>{esc(short_path(n['url'], data['base']))}</code></td>"
#                                f"<td><code>{esc(n['body'])}</code></td></tr>")
#                 out.append("</table>")
#             out.append(f"<div class=muted>plus {net['static_count']} static files ({net['static_kb']} KB)</div>")
#             if a.get("console"):
#                 out.append("<div class=bad>Console: " + esc(" | ".join(a["console"])) + "</div>")
#             inv = a.get("inventory")
#             if inv:
#                 t = inv.get("timing") or {}
#                 out.append("<details><summary>Page inventory: " + esc(inv.get("title")) +
#                            (f" &middot; TTFB {t.get('ttfb_ms')} ms, load {t.get('load_ms')} ms" if t else "") +
#                            (" &middot; <span class=bad>scrolls sideways</span>" if inv.get("overflowX") else "") + "</summary>")
#                 out.append("<p><b>Headings:</b> " + esc(" | ".join(inv.get("headings", []))) + "</p>")
#                 out.append("<p><b>Buttons:</b> " + esc(" | ".join(
#                     b["text"] + (" (disabled)" if b["disabled"] else "") for b in inv.get("buttons", []))) + "</p>")
#                 out.append("<p><b>Fields:</b> " + esc(" | ".join(
#                     f"{i['type']}:{i['name'] or i['placeholder']}" for i in inv.get("inputs", []))) + "</p>")
#                 out.append("<p><b>Links:</b> " + esc(" | ".join(
#                     f"{l['text']} -> {l['href']}" for l in inv.get("links", []))) + "</p></details>")
#             out.append("</div>")
#         out.append("</div>")
#     out.append("</main>")
#     return "".join(out)


# def build_data(rec, base):
#     counts = {}
#     for r in rec.results:
#         counts[r["status"]] = counts.get(r["status"], 0) + 1
#     all_calls = [n for s in rec.sections for a in s["actions"] for n in a["net"]["calls"]]
#     slowest = sorted((n for n in all_calls if n.get("ms")), key=lambda n: -n["ms"])[:8]
#     n_console = sum(len(a["console"]) for s in rec.sections for a in s["actions"])
#     return {"base": base, "run": datetime.now().strftime("%Y-%m-%d %H:%M"), "counts": counts,
#             "results": rec.results, "sections": rec.sections, "extra": rec.extra,
#             "n_calls": len(all_calls), "n_shots": rec.n_shots, "n_console": n_console, "slowest": slowest}


# def write_reports(rec, base, out_dir):
#     data = build_data(rec, base)
#     (out_dir / "report.html").write_text(render_html(data), encoding="utf-8")
#     (out_dir / "report.json").write_text(json.dumps(data, indent=1, default=str), encoding="utf-8")
#     lines = ["# Smoke test report", f"Site: {base}", f"Run: {data['run']}", "",
#              "| Check | Result | Detail |", "| --- | --- | --- |"]
#     for r in data["results"]:
#         lines.append(f"| {r['name']} | {r['status']} | {r['detail'].replace('|', '/')} |")
#     lines += ["", "  ".join(f"{k} {v}" for k, v in sorted(data["counts"].items())), "",
#               "NOT TESTED by this script (do by hand): approve, return and reject with a reason, and the history entry each creates."]
#     (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
#     return data


# # ----------------------------------------------------------------------------- main run
# def main():
#     ap = argparse.ArgumentParser(description="Detailed smoke test for the live Licence Desk site")
#     ap.add_argument("--base-url", default="https://license-deck.vercel.app")
#     ap.add_argument("--ai-url", default=os.environ.get("AI_SERVICE_URL", "https://license-deck-production.up.railway.app"))
#     ap.add_argument("--headed", action="store_true")
#     ap.add_argument("--slowmo", type=int, default=0, help="milliseconds to slow each browser action")
#     ap.add_argument("--ai-timeout", type=int, default=90)
#     ap.add_argument("--trace", action="store_true", help="save Playwright traces (contain cookies, do not share)")
#     ap.add_argument("--video", action="store_true", help="record video (do not share)")
#     ap.add_argument("--no-inventory", dest="inventory", action="store_false", help="skip the page inventory")
#     args = ap.parse_args()
#     base = args.base_url.rstrip("/")
#     ai_url = args.ai_url.rstrip("/")

#     from playwright.sync_api import sync_playwright

#     username = os.environ.get("OFFICER_USERNAME") or input("Officer username: ")
#     password = os.environ.get("OFFICER_PASSWORD") or getpass.getpass("Officer password: ")

#     out_dir = Path("smoke-test-results") / datetime.now().strftime("%Y%m%d-%H%M%S")
#     out_dir.mkdir(parents=True, exist_ok=True)
#     R = Recorder(out_dir, base, args)
#     state = {"signed_in": False, "app_open": False}

#     with sync_playwright() as pw:
#         browser = pw.chromium.launch(headless=not args.headed, slow_mo=args.slowmo)

#         def new_ctx(width=1280, height=900, storage=None, name="ctx"):
#             kw = {"viewport": {"width": width, "height": height}}
#             if storage:
#                 kw["storage_state"] = storage
#             if args.video:
#                 kw["record_video_dir"] = str(out_dir / "video" / name)
#             ctx = browser.new_context(**kw)
#             if args.trace:
#                 ctx.tracing.start(screenshots=True, snapshots=True)
#             return ctx

#         def end_ctx(ctx, name):
#             if args.trace:
#                 try:
#                     (out_dir / "trace").mkdir(exist_ok=True)
#                     ctx.tracing.stop(path=str(out_dir / "trace" / f"{name}.zip"))
#                 except Exception:
#                     pass
#             ctx.close()

#         # ======================= 1. AI service, called directly =======================
#         with R.section("AI service (Railway), called directly"):
#             req = pw.request.new_context()
#             rows = []

#             def call(method, path, **kw):
#                 t0 = time.time()
#                 try:
#                     r = getattr(req, method)(ai_url + path, timeout=90000, **kw)
#                     ms = round((time.time() - t0) * 1000)
#                     body = redact(snippet(r.text(), 120))
#                     rows.append({"call": f"{method.upper()} {path}", "status": r.status, "ms": ms, "response": body})
#                     return r.status, ms
#                 except Exception as exc:  # noqa: BLE001
#                     rows.append({"call": f"{method.upper()} {path}", "status": "error", "ms": round((time.time() - t0) * 1000),
#                                  "response": str(exc).splitlines()[0][:120]})
#                     return None, None

#             st, ms = call("get", "/health")
#             R.result("AI service /health answers", "PASS" if st == 200 else "FAIL",
#                      f"HTTP {st}, {ms} ms (first call, includes any cold start)")
#             st2, ms2 = call("get", "/health")
#             if st2 == 200:
#                 R.result("AI service warm response time", "PASS" if ms2 < 1500 else "WARN", f"{ms2} ms")
#             st3, _ = call("post", "/analyze")  # no files on purpose: should be a clean 4xx, never a crash
#             if st3 is None:
#                 R.result("AI service /analyze rejects an empty request cleanly", "FAIL", "no response")
#             elif 400 <= st3 < 500:
#                 R.result("AI service /analyze rejects an empty request cleanly", "PASS", f"HTTP {st3}")
#             elif st3 >= 500:
#                 R.result("AI service /analyze rejects an empty request cleanly", "FAIL", f"HTTP {st3} (server error on bad input)")
#             else:
#                 R.result("AI service /analyze rejects an empty request cleanly", "WARN", f"HTTP {st3}")
#             R.extra["ai_service"] = rows
#             req.dispose()

#         # ======================= 2. Home page (signed out) =======================
#         anon = new_ctx(name="anon")
#         home = anon.new_page()
#         R.watch(home)
#         with R.section("Home page (signed out)"):
#             resp_holder = {}
#             R.act(home, "Open home page", lambda: resp_holder.setdefault("r", home.goto(base, wait_until="domcontentloaded", timeout=60000)))
#             resp = resp_holder.get("r")
#             text = body_text(home)
#             R.result("Home page loads", "PASS" if resp and resp.status < 400 else "FAIL", f"HTTP {resp.status if resp else 'none'}")
#             if resp:
#                 R.extra["headers"] = analyze_headers(resp.headers)
#             R.shot(home, "home full page", full=True)
#             R.result("Home page is the latest version", "FAIL" if "Start an application" in text else "PASS",
#                      "still shows 'Start an application' (links to /apply, which is not built)" if "Start an application" in text else "no 'Start an application' button")
#             bad = home.locator("a[href$='/apply'], a[href*='/apply?']").count()
#             R.result("No link to the unbuilt /apply page", "FAIL" if bad else "PASS", f"{bad} link(s)" if bad else "")
#             missing = [t for t in ("Sign in", "Track an application") if t not in text]
#             R.result("Home has Sign in + Track links", "FAIL" if missing else "PASS", f"missing {missing}" if missing else "")

#             gu = home.get_by_role("button", name="ગુજરાતી")
#             if gu.count():
#                 R.act(home, "Click ગુજરાતી (switch to Gujarati)", lambda: gu.first.click(), locator=gu)
#                 n = len(GUJARATI.findall(body_text(home)))
#                 R.result("Gujarati toggle works on home page", "PASS" if n > 30 else "FAIL", f"{n} Gujarati characters")
#                 en = home.get_by_role("button", name="English")
#                 if en.count():
#                     R.act(home, "Click English (switch back)", lambda: en.first.click(), locator=en)
#             else:
#                 R.result("Gujarati toggle works on home page", "FAIL", "button not found")

#         # ======================= 3. Signed out dashboard =======================
#         with R.section("Dashboard while signed out"):
#             ctx = new_ctx(name="anon-dashboard")
#             pg = ctx.new_page()
#             R.watch(pg)
#             R.act(pg, "Open /dashboard without signing in", lambda: pg.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
#             time.sleep(3)
#             leaks = leaked_names(body_text(pg))
#             R.result("Dashboard hides data when signed out", "FAIL" if leaks else "PASS",
#                      f"names visible: {leaks[:3]}" if leaks else f"ended on {short_path(pg.url, base) or '/'}")
#             end_ctx(ctx, "anon-dashboard")

#         # ======================= 4. Officer sign-in =======================
#         officer = new_ctx(name="officer")
#         op = officer.new_page()
#         R.watch(op)
#         with R.section("Officer sign-in"):
#             R.act(op, "Open /login/officer", lambda: op.goto(base + "/login/officer", wait_until="domcontentloaded", timeout=60000))
#             user_in = op.locator("input:not([type=password]):not([type=hidden]):not([type=checkbox])").first
#             pass_in = op.locator("input[type=password]").first
#             if not (pass_in.count() and user_in.count()):
#                 R.result("Officer sign-in form found", "FAIL", "username/password fields not found")
#             else:
#                 R.act(op, "Type the officer username", lambda: user_in.fill(username), locator=user_in)
#                 R.act(op, "Type the password (hidden in the report)", lambda: pass_in.fill(password), locator=pass_in)
#                 sub = find_submit(op)
#                 if not sub.count():
#                     R.result("Officer sign-in", "FAIL", "no submit button")
#                 else:
#                     t0 = time.time()
#                     R.act(op, "Click the sign-in button", lambda: (sub.first.click(), op.wait_for_url(re.compile(r"/dashboard"), timeout=30000)),
#                           locator=sub)
#                     if "/dashboard" in op.url:
#                         state["signed_in"] = True
#                         R.result("Officer sign-in", "PASS", f"reached dashboard in {round(time.time() - t0, 1)} s")
#                     else:
#                         alert = op.locator("[role=alert]")
#                         msg = alert.first.inner_text() if alert.count() else snippet(body_text(op), 120)
#                         R.result("Officer sign-in", "FAIL", f"did not reach the dashboard. Page says: '{snippet(msg, 120)}'")
#             rows, problems = analyze_cookies(officer.cookies())
#             R.extra["cookies"] = rows
#             if rows:
#                 R.result("Session cookie flags (HttpOnly + Secure)", "FAIL" if problems else "PASS",
#                          "; ".join(problems[:2]) if problems else f"{len(rows)} cookie(s), all HttpOnly and Secure")
#             else:
#                 R.result("Session cookie flags (HttpOnly + Secure)", "INFO", "no cookies found")

#         # ======================= 5. Dashboard with data =======================
#         with R.section("Dashboard (signed in)"):
#             if not state["signed_in"]:
#                 R.result("Dashboard shows pending applications", "SKIP", "not signed in")
#             else:
#                 waited = wait_until_loaded(op, 40)
#                 text = body_text(op)
#                 R.shot(op, "dashboard full page", full=True)
#                 found = [n for n in QUEUE_NAMES if n in text]
#                 if len(found) == len(QUEUE_NAMES):
#                     R.result("Dashboard shows the 7 pending applications", "PASS", f"data visible after {waited} s")
#                 elif found:
#                     R.result("Dashboard shows the 7 pending applications", "WARN", f"{len(found)} of 7 visible (data may have changed)")
#                 else:
#                     R.result("Dashboard shows the 7 pending applications", "FAIL", f"none visible. Page says: '{snippet(text)}'")
#                 gu = op.get_by_role("button", name="ગુજરાતી")
#                 if gu.count():
#                     R.act(op, "Click ગુજરાતી on the dashboard", lambda: gu.first.click(), locator=gu)
#                     t = body_text(op)
#                     n = len(GUJARATI.findall(t))
#                     R.result("Dashboard is translated to Gujarati", "PASS" if n > 80 else "FAIL", f"{n} Gujarati characters")
#                     over = op.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
#                     R.result("Gujarati dashboard fits the screen", "FAIL" if over else "PASS", "scrolls sideways" if over else "")
#                     en = op.get_by_role("button", name="English")
#                     if en.count():
#                         R.act(op, "Click English on the dashboard", lambda: en.first.click(), locator=en)
#                 flt = op.locator("select")
#                 if flt.count():
#                     try:
#                         R.act(op, "Filter by status: Rejected", lambda: flt.first.select_option(label="Rejected"), locator=flt)
#                         t = body_text(op)
#                         R.result("Status filter works", "PASS" if "Chirag Zaveri" in t else "WARN",
#                                  "Rejected filter shows Chirag Zaveri" if "Chirag Zaveri" in t else "Chirag Zaveri not shown")
#                         R.act(op, "Reset the filter", lambda: flt.first.select_option(index=0))
#                     except Exception as exc:  # noqa: BLE001
#                         R.result("Status filter works", "WARN", str(exc).splitlines()[0][:120])

#         # ======================= 6. Open an application =======================
#         with R.section("Application review page"):
#             if not state["signed_in"]:
#                 R.result("Open an application", "SKIP", "not signed in")
#             else:
#                 if "/dashboard" in op.url and op.url.rstrip("/").split("/")[-1] != "dashboard":
#                     op.goto(base + "/dashboard")
#                     wait_until_loaded(op, 30)
#                 links = op.locator("a[href*='/dashboard/']")
#                 target = None
#                 for i in range(links.count()):
#                     if "Hetal Shah" in (links.nth(i).inner_text() or ""):
#                         target = links.nth(i)
#                         break
#                 if target is None and links.count():
#                     target = links.first
#                 if target is None:
#                     row = op.get_by_text("Hetal Shah").first
#                     if row.count():
#                         R.act(
#                             op,
#                             "Click the row for Hetal Shah (#3)",
#                             lambda: (row.click(), op.wait_for_url(re.compile(r"/dashboard/\d+$"), timeout=30000),
#                                      op.locator(".review-heading").wait_for(state="visible", timeout=30000)),
#                             locator=row,
#                         )
#                     else:
#                         R.result("Open an application", "FAIL", "no application link or row found")
#                 else:
#                     href = target.get_attribute("href") or ""
#                     expected_url = re.compile(re.escape(href) + r"/?$") if href else re.compile(r"/dashboard/\d+$")
#                     row = target.locator("xpath=ancestor::tr")
#                     click_target = row.locator("td").nth(1) if row.count() and row.locator("td").count() > 1 else target
#                     R.act(
#                         op,
#                         "Click the application row",
#                         lambda: (click_target.click(), op.wait_for_url(expected_url, timeout=30000),
#                                  op.locator(".review-heading").wait_for(state="visible", timeout=30000)),
#                         locator=click_target,
#                     )
#                 text = body_text(op)
#                 R.shot(op, "application page full", full=True)
#                 is_detail_url = re.search(r"/dashboard/\d+/?$", op.url) is not None
#                 has_review_heading = op.locator(".review-heading h1").count() == 1
#                 ok = is_detail_url and has_review_heading and "Loading" not in text
#                 R.result("Application page loads", "PASS" if ok else "FAIL",
#                          f"{short_path(op.url, base)} with review content" if ok else f"on {short_path(op.url, base)}, missing review page content: '{snippet(text)}'")
#                 state["app_open"] = ok
#                 if ok:
#                     has_hist = op.locator(".review-history-card .history-list li").count() > 0 and re.search(r"history|ઇતિહાસ", text, re.I) is not None
#                     R.result("History section is shown", "PASS" if has_hist else "WARN", "" if has_hist else "no 'History' text on the page")
#                     images = op.locator(".review-documents-card img")
#                     image_states = images.evaluate_all("imgs => imgs.map(img => img.complete && img.naturalWidth > 0)")
#                     docs_ok = len(image_states) >= 2 and all(image_states)
#                     R.result("Documents/photos are shown", "PASS" if docs_ok else "WARN",
#                              f"{sum(image_states)} of {len(image_states)} document image(s) loaded" if image_states else "no document previews found")

#         # ======================= 7. AI checks =======================
#         with R.section("AI checks on an application"):
#             if not state["app_open"]:
#                 R.result("Run AI checks", "SKIP", "no application page open")
#             else:
#                 btn = op.get_by_role("button", name=re.compile(r"run ai|ai check", re.I))
#                 if not btn.count():
#                     R.result("Run AI checks button", "FAIL", "button not found on the application page")
#                 else:
#                     history = op.locator(".review-history-card .history-list li")
#                     before_events = history.count()
#                     t0 = time.time()
#                     R.act(op, "Click 'Run AI checks'", lambda: btn.first.click(), locator=btn, settle_ms=3000)
#                     outcome, woke, error_text = None, False, ""
#                     while time.time() - t0 < args.ai_timeout:
#                         page_text = body_text(op)
#                         woke = woke or bool(re.search(r"waking up", page_text, re.I))
#                         if history.count() > before_events and op.locator(".ai-results").count() > 0:
#                             outcome = "evidence"
#                             break
#                         alerts = op.locator(".decision-card .decision-error[role='alert']")
#                         if alerts.count():
#                             error_text = alerts.last.inner_text().strip()
#                         if error_text:
#                             outcome = "error"
#                             break
#                         time.sleep(1)
#                     took = round(time.time() - t0, 1)
#                     R.act(op, f"Look at the result after {took} s", lambda: None, settle_ms=0)
#                     if outcome == "evidence":
#                         R.result("AI checks return evidence", "PASS", f"{took} s" + (" (service was waking up)" if woke else ""))
#                     elif outcome == "error":
#                         R.result("AI checks return evidence", "FAIL",
#                                  f"after {took} s: '{snippet(error_text)}'")
#                     else:
#                         R.result("AI checks return evidence", "FAIL",
#                                  f"no new AI history entry with evidence after {args.ai_timeout} s")

#         # ======================= 8. Mobile =======================
#         with R.section("Phone-sized screen (390 px)"):
#             if not state["signed_in"]:
#                 R.result("Mobile layout", "SKIP", "not signed in")
#             else:
#                 mctx = new_ctx(390, 844, storage=officer.storage_state(), name="mobile")
#                 mp = mctx.new_page()
#                 R.watch(mp)
#                 R.act(mp, "Open the dashboard on a phone-sized screen", lambda: mp.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
#                 wait_until_loaded(mp, 30)
#                 R.shot(mp, "mobile dashboard full", full=True)
#                 over = mp.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
#                 R.result("Dashboard fits a phone screen", "FAIL" if over else "PASS", "scrolls sideways" if over else "no sideways scrolling")
#                 small = mp.evaluate("""() => [...document.querySelectorAll('button,a')].filter(e => e.offsetWidth &&
#                     (e.getBoundingClientRect().height < 32)).length""")
#                 R.result("Tap targets on phone", "PASS" if small <= 3 else "WARN", f"{small} buttons/links shorter than 32 px")
#                 end_ctx(mctx, "mobile")

#         # ======================= 9. Applicant tracking =======================
#         with R.section("Applicant tracking"):
#             ctx = new_ctx(name="applicant")
#             pg = ctx.new_page()
#             R.watch(pg)
#             R.act(pg, "Open /track", lambda: pg.goto(base + "/track", wait_until="domcontentloaded", timeout=60000))
#             ok1 = fill_by_hint(pg, ("application", "id", "reference"), TRACK_ID)
#             ok2 = fill_by_hint(pg, ("phone", "mobile", "tel"), TRACK_PHONE)
#             if not (ok1 and ok2):
#                 R.result("Applicant tracking form", "FAIL", "could not find the application ID / phone fields")
#             else:
#                 R.act(pg, "Type the sample application ID and phone", lambda: None)
#                 fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP)
#                 sub = find_submit(pg)
#                 if sub.count():
#                     R.act(pg, "Submit the tracking form", lambda: sub.first.click(), locator=sub)
#                 if fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP):
#                     sub = find_submit(pg)
#                     if sub.count():
#                         R.act(pg, "Enter the demo OTP and continue", lambda: sub.first.click(), locator=sub)
#                 time.sleep(2)
#                 t = body_text(pg)
#                 good = "Kavita" in t and re.search(r"history|ઇતિહાસ", t, re.I)
#                 R.result("Applicant sees status and history", "PASS" if good else "FAIL",
#                          "" if good else f"did not reach a status page: '{snippet(t)}'")
#             end_ctx(ctx, "applicant")

#         # ======================= 10. Sign out =======================
#         with R.section("Sign out"):
#             if not state["signed_in"]:
#                 R.result("Sign out", "SKIP", "not signed in")
#             else:
#                 op.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000)
#                 out = op.get_by_role("button", name=re.compile(r"sign out|log out|logout", re.I))
#                 if not out.count():
#                     out = op.get_by_role("link", name=re.compile(r"sign out|log out|logout", re.I))
#                 if not out.count():
#                     R.result("Sign out", "FAIL", "no sign-out control found")
#                 else:
#                     R.act(op, "Click Sign out", lambda: out.first.click(), locator=out)
#                     R.act(op, "Open /dashboard again after signing out", lambda: op.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
#                     time.sleep(3)
#                     leaks = leaked_names(body_text(op))
#                     R.result("Dashboard is locked after sign-out", "FAIL" if leaks else "PASS",
#                              f"data still visible: {leaks[:3]}" if leaks else f"ended on {short_path(op.url, base) or '/'}")

#         end_ctx(anon, "anon")
#         end_ctx(officer, "officer")
#         browser.close()

#     # ---- whole-run checks
#     with R.section("Whole-run checks"):
#         calls = [n for s in R.sections for a in s["actions"] for n in a["net"]["calls"]]
#         errs = [n for n in calls if (n.get("status") or 0) >= 500]
#         R.result("No server errors (HTTP 5xx)", "FAIL" if errs else "PASS",
#                  "; ".join(f"{e['status']} {short_path(e['url'], base)}" for e in errs[:3]) if errs else f"{len(calls)} calls checked")
#         failed = [n for n in calls if n.get("failure")]
#         R.result("No failed network requests", "WARN" if failed else "PASS",
#                  "; ".join(short_path(f["url"], base) for f in failed[:3]) if failed else "")
#         cons = [m for s in R.sections for a in s["actions"] for m in a["console"]]
#         R.result("No console errors in the pages", "WARN" if cons else "PASS", " | ".join(cons[:3]) if cons else "")
#         hdr = {h["header"]: h["present"] for h in R.extra.get("headers", [])}
#         if hdr:
#             miss = [k for k, v in hdr.items() if not v]
#             R.result("Security headers", "INFO", "missing: " + ", ".join(miss) if miss else "all common headers present")

#     data = write_reports(R, base, out_dir)
#     c = data["counts"]
#     print("\n" + "=" * 60)
#     print("   ".join(f"{k} {c.get(k, 0)}" for k in ("PASS", "WARN", "FAIL", "INFO", "SKIP")))
#     print(f"Open:  {out_dir / 'report.html'}")
#     print(f"Send me: {out_dir / 'report.json'} (and the screenshots folder if you want me to look at the pages)")
#     sys.exit(1 if c.get("FAIL") else 0)


# if __name__ == "__main__":
#     main()

#!/usr/bin/env python3
"""
Licence Desk - detailed smoke test for the deployed site, run in a real browser.

SETUP (once):
    python3 -m pip install playwright
    python3 -m playwright install chromium

RUN:
    export OFFICER_USERNAME="<demo officer username>"
    export OFFICER_PASSWORD="<demo officer password>"
    python3 scripts/smoke_test.py
    # useful options:
    #   --base-url https://license-deck.vercel.app
    #   --ai-url   https://license-deck-production.up.railway.app
    #   --headed            watch the browser
    #   --slowmo 300        slow every action down (ms) so you can follow it
    #   --trace             also save a Playwright trace (see warning below)
    #   --video             also record a video of each browser session

WHAT YOU GET  (./smoke-test-results/<timestamp>/):
    report.html      open this one. Every section lists each click/typing step with a screenshot
                     before and after, the network calls made during that step (method, status, time,
                     URL, response metadata), console errors, and an inventory of the buttons,
                     links and fields found on the page.
    report.json      the same data in machine-readable form (send this one for review)
    report.md        a short summary
    screenshots/     every screenshot

SAFETY
    - Read-only, with ONE exception: "Run AI checks" saves one AI event in an application's history.
      It never approves, returns or rejects anything.
    - The password is never written to the report. Cookie VALUES are never written (only their flags).
      Network response bodies are not captured; metadata is retained to keep
      the synchronous browser recorder non-blocking.
    - --trace and --video can contain cookies and typed text. Do NOT share those files publicly.

Exit code is 1 if any check FAILED.
"""
import argparse
import getpass
import html
import json
import os
import re
import sys
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

ALL_NAMES = [
    "Kavita Patel", "Jignesh Desai", "Hetal Shah", "Mehul Mehta", "Pooja Solanki",
    "Rakesh Chauhan", "Nirali Parmar", "Bhavesh Rana", "Dhara Joshi", "Kunal Trivedi",
    "Sejal Gandhi", "Vishal Vyas", "Krupa Modi", "Tejas Bhatt", "Riddhi Thakkar",
    "Harsh Kapadia", "Mansi Rathod", "Parth Dave", "Foram Vora", "Chirag Zaveri",
]
# Applications expected in the officer queue on freshly seeded data
QUEUE_NAMES = [
    "Pooja Solanki", "Kavita Patel", "Rakesh Chauhan", "Jignesh Desai",
    "Nirali Parmar", "Mehul Mehta", "Hetal Shah",
]
GUJARATI = re.compile(r"[\u0A80-\u0AFF]")

# Public demo applicant for the tracking page (sample data)
TRACK_ID = "LD-KAVITA-PATEL-2001"
TRACK_PHONE = "9000000001"
TRACK_OTP = "123456"

SECURITY_HEADERS = [
    "strict-transport-security", "x-content-type-options", "x-frame-options",
    "content-security-policy", "referrer-policy", "permissions-policy",
]
STATIC_TYPES = {"script", "stylesheet", "image", "font", "media", "manifest", "other", "ping", "texttrack"}

SECRET_JSON = re.compile(r'("(?:password|passwd|token|secret|session|authorization|cookie|otp|key)[^"]*"\s*:\s*)"[^"]*"', re.I)
LONG_TOKEN = re.compile(r"\b[A-Za-z0-9_\-]{32,}\b")


# ----------------------------------------------------------------------------- helpers (pure)
def redact(text):
    """Mask secret-looking values before anything is written to the report."""
    text = SECRET_JSON.sub(r'\1"***"', text or "")
    return LONG_TOKEN.sub("***", text)


def snippet(text, n=160):
    return re.sub(r"\s+", " ", text or "").strip()[:n]


def slug(text, n=40):
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")[:n] or "shot"


def leaked_names(text):
    return [n for n in ALL_NAMES if n in text]


def short_path(url, base=""):
    u = url.replace(base, "") if base else url
    return u if len(u) <= 110 else u[:107] + "..."


def analyze_cookies(cookies):
    """Describe cookies by flags only (never values). Returns (rows, problems)."""
    rows, problems = [], []
    for c in cookies:
        row = {
            "name": c.get("name", "?"),
            "domain": c.get("domain", ""),
            "path": c.get("path", ""),
            "httpOnly": bool(c.get("httpOnly")),
            "secure": bool(c.get("secure")),
            "sameSite": c.get("sameSite", "None"),
            "expires": (datetime.fromtimestamp(c["expires"]).strftime("%Y-%m-%d %H:%M")
                        if c.get("expires", -1) and c.get("expires", -1) > 0 else "session"),
        }
        rows.append(row)
        if not row["httpOnly"]:
            problems.append(f"cookie '{row['name']}' is readable by JavaScript (no HttpOnly)")
        if not row["secure"]:
            problems.append(f"cookie '{row['name']}' is not marked Secure")
    return rows, problems


def analyze_headers(headers):
    h = {k.lower(): v for k, v in (headers or {}).items()}
    return [{"header": k, "present": k in h, "value": snippet(h.get(k, ""), 90)} for k in SECURITY_HEADERS]


# ----------------------------------------------------------------------------- recorder
class Recorder:
    def __init__(self, out_dir, base, args):
        self.out = out_dir
        self.shots_dir = out_dir / "screenshots"
        self.shots_dir.mkdir(parents=True, exist_ok=True)
        self.base = base
        self.args = args
        self.sections = []
        self.sec = None
        self.results = []
        self.n_shots = 0
        self.pending = {}
        self.buffer = []
        self.console = []
        self.extra = {}  # cookies, headers, ai service, etc.

    # ---- sections and results
    @contextmanager
    def section(self, title):
        sec = {"title": title, "actions": [], "results": [], "t0": time.time(), "ms": 0}
        self.sections.append(sec)
        self.sec = sec
        print(f"\n== {title}", flush=True)
        try:
            yield sec
        except Exception as exc:  # noqa: BLE001
            self.result(f"{title}: unexpected error", "FAIL", str(exc)[:220])
        sec["ms"] = round((time.time() - sec["t0"]) * 1000)

    def result(self, name, status, detail=""):
        item = {"name": name, "status": status, "detail": detail}
        (self.sec["results"] if self.sec else []).append(item)
        self.results.append(item)
        print(f"  [{status}] {name}" + (f" - {detail}" if detail else ""), flush=True)

    # ---- browser watching
    def watch(self, page, label=""):
        page.on("request", self._on_request)
        page.on("response", self._on_response)
        page.on("requestfailed", self._on_failed)
        page.on("console", lambda m: self.console.append(f"{m.type}: {snippet(m.text, 200)}")
                if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: self.console.append(f"pageerror: {snippet(str(e), 200)}"))

    def _on_request(self, req):
        self.pending[id(req)] = {"t": time.time(), "req": req, "method": req.method, "url": req.url,
                                  "type": req.resource_type}

    def _on_response(self, resp):
        req = resp.request
        rec = self.pending.pop(id(req), None) or {"t": time.time(), "method": req.method, "url": req.url,
                                                   "type": req.resource_type}
        rec["status"] = resp.status
        rec["ms"] = round((time.time() - rec["t"]) * 1000)
        try:
            rec["ctype"] = resp.headers.get("content-type", "")
            rec["size"] = resp.headers.get("content-length")
        except Exception:
            rec["ctype"], rec["size"] = "", None
        # Keep only metadata. Reading resp.text() later from collect_net() can
        # block the synchronous Playwright event loop while a navigation is in
        # flight (notably during sign-out). Network body previews are optional;
        # URL, status, timing and content type are sufficient for this report.
        rec.pop("req", None)
        self.buffer.append(rec)

    def _on_failed(self, req):
        rec = self.pending.pop(id(req), None) or {"t": time.time(), "method": req.method, "url": req.url,
                                                   "type": req.resource_type}
        rec["status"] = 0
        rec["ms"] = round((time.time() - rec["t"]) * 1000)
        try:
            rec["failure"] = str(req.failure)
        except Exception:
            rec["failure"] = "failed"
        rec.pop("req", None)
        self.buffer.append(rec)

    def collect_net(self):
        """Turn the buffered network events into report rows."""
        api, static_count, static_bytes = [], 0, 0
        for rec in self.buffer:
            typ = rec.get("type", "")
            if typ in STATIC_TYPES and rec.get("status", 0) < 400 and rec.get("status", 0) != 0:
                static_count += 1
                try:
                    static_bytes += int(rec.get("size") or 0)
                except ValueError:
                    pass
                continue
            row = {"method": rec.get("method"), "url": rec.get("url", ""), "type": typ,
                   "status": rec.get("status"), "ms": rec.get("ms"), "size": rec.get("size"),
                   "failure": rec.get("failure"), "body": ""}
            # Deliberately do not read response bodies here. Playwright's
            # synchronous Response.text() has no per-call timeout and may wait
            # on an unfinished/streaming response, blocking navigation and
            # report generation. Preserve the response metadata instead.
            row["body"] = ""
            api.append(row)
        self.buffer = []
        return {"calls": api, "static_count": static_count, "static_kb": round(static_bytes / 1024)}

    def collect_console(self):
        msgs, self.console = self.console[:], []
        return msgs[:12]

    # ---- screenshots, inventory
    def shot(self, page, label, full=False):
        self.n_shots += 1
        name = f"{self.n_shots:03d}-{slug(label)}.jpg"
        try:
            page.screenshot(path=str(self.shots_dir / name), type="jpeg", quality=60, full_page=full)
            return f"screenshots/{name}"
        except Exception:
            return None

    def inventory(self, page):
        js = """() => {
          const vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
          const txt = e => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 60);
          const nav = performance.getEntriesByType('navigation')[0];
          return {
            title: document.title,
            headings: [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(txt).slice(0, 15),
            buttons: [...document.querySelectorAll('button,[role=button]')].filter(vis)
                      .map(e => ({text: txt(e), disabled: !!e.disabled})).slice(0, 40),
            links: [...document.querySelectorAll('a[href]')].filter(vis)
                      .map(e => ({text: txt(e), href: e.getAttribute('href')})).slice(0, 40),
            inputs: [...document.querySelectorAll('input,textarea,select')].filter(vis)
                      .map(e => ({type: e.type || e.tagName.toLowerCase(),
                                  name: e.name || e.id || '', placeholder: e.placeholder || ''})).slice(0, 20),
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            timing: nav ? {ttfb_ms: Math.round(nav.responseStart), dom_ms: Math.round(nav.domContentLoadedEventEnd),
                           load_ms: Math.round(nav.loadEventEnd)} : null
          };
        }"""
        try:
            return page.evaluate(js)
        except Exception:
            return None

    # ---- the one place every click/typing/navigation goes through
    def act(self, page, desc, fn, locator=None, settle_ms=8000):
        entry = {"n": len(self.sec["actions"]) + 1, "desc": desc, "from": short_path(page.url, self.base),
                 "before": None, "after": None, "error": None}
        if locator is not None:
            try:
                locator.first.evaluate("e => { e.style.outline = '3px solid #e11'; e.style.outlineOffset = '2px'; }")
                entry["before"] = self.shot(page, "before " + desc)
            except Exception:
                pass
        t0 = time.time()
        try:
            fn()
        except Exception as exc:  # noqa: BLE001
            entry["error"] = str(exc).splitlines()[0][:200]
        settle(page, settle_ms)
        entry["ms"] = round((time.time() - t0) * 1000)
        entry["to"] = short_path(page.url, self.base)
        entry["after"] = self.shot(page, "after " + desc)
        entry["net"] = self.collect_net()
        entry["console"] = self.collect_console()
        entry["inventory"] = self.inventory(page) if self.args.inventory else None
        self.sec["actions"].append(entry)
        flag = "  !! " + entry["error"] if entry["error"] else ""
        print(f"    {entry['n']:>2}. {desc} ({entry['ms']} ms, {len(entry['net']['calls'])} calls){flag}", flush=True)
        return entry["error"] is None


def settle(page, timeout=15000):
    try:
        page.wait_for_load_state("networkidle", timeout=timeout)
    except Exception:
        pass


def body_text(page):
    try:
        return page.inner_text("body")
    except Exception:
        return ""


def wait_until_loaded(page, seconds=40):
    """Wait until 'Loading...' text/skeletons are gone. Returns seconds waited."""
    t0 = time.time()
    while time.time() - t0 < seconds:
        text = body_text(page)
        if "Loading" not in text and len(text) > 200:
            break
        time.sleep(1)
    return round(time.time() - t0, 1)


def fill_by_hint(page, hints, value):
    inputs = page.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio])")
    for i in range(inputs.count()):
        el = inputs.nth(i)
        try:
            if not el.is_visible() or el.input_value() != "":
                continue
            blob = " ".join((el.get_attribute(a) or "") for a in
                            ("name", "id", "placeholder", "aria-label", "autocomplete")).lower()
            if any(h in blob for h in hints):
                el.fill(value)
                return True
        except Exception:
            continue
    return False


def find_submit(page):
    import re as _re
    btn = page.locator("button[type=submit]")
    if btn.count():
        return btn
    return page.get_by_role("button", name=_re.compile(r"sign in|log in|continue|submit|verify|track|view|next", _re.I))


# ----------------------------------------------------------------------------- report rendering
CSS = """
body{font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f5f7fc;color:#14161f}
header{background:#0b0b0f;color:#fff;padding:16px 24px;border-bottom:4px solid #1d4ed8}
main{max-width:1180px;margin:0 auto;padding:20px}
h2{margin:28px 0 8px} h3{margin:0 0 6px}
.card{background:#fff;border:1px solid #d9e0f0;border-radius:10px;padding:14px 16px;margin:12px 0}
.badge{display:inline-block;padding:1px 9px;border-radius:99px;font-weight:700;font-size:12px;color:#fff}
.PASS{background:#15803d}.FAIL{background:#b91c1c}.WARN{background:#b45309}.INFO{background:#1d4ed8}.SKIP{background:#6b7280}
table{border-collapse:collapse;width:100%;font-size:13px} td,th{border-top:1px solid #e3e8f4;padding:4px 8px;text-align:left;vertical-align:top}
th{background:#eaf0ff;font-size:12px;text-transform:uppercase;letter-spacing:.3px}
code{font:12px ui-monospace,Menlo,monospace;word-break:break-all}
.shots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
.shots figure{margin:0;max-width:340px} .shots img{width:100%;border:1px solid #cdd6ea;border-radius:6px}
.shots figcaption{font-size:11px;color:#5a6072}
.bad{color:#b91c1c;font-weight:600} .muted{color:#5a6072}
details{margin:4px 0} summary{cursor:pointer;color:#1e3a8a}
.action{border-top:2px solid #e3e8f4;margin-top:14px;padding-top:10px}
"""


def esc(x):
    return html.escape(str(x if x is not None else ""))


def render_html(data):
    out = [f"<!doctype html><meta charset=utf-8><title>Smoke test report</title><style>{CSS}</style>",
           f"<header><h1 style='margin:0'>Licence Desk smoke test</h1>"
           f"<div>{esc(data['base'])} &middot; {esc(data['run'])}</div></header><main>"]
    c = data["counts"]
    out.append("<div class=card><h3>Summary</h3>" + " ".join(
        f"<span class='badge {k}'>{k} {c.get(k, 0)}</span>" for k in ("PASS", "WARN", "FAIL", "INFO", "SKIP")) +
        f"<p class=muted>{data['n_calls']} API/page calls, {data['n_shots']} screenshots, "
        f"{data['n_console']} console problems.</p>")
    out.append("<table><tr><th>Result</th><th>Check</th><th>Detail</th></tr>")
    for r in data["results"]:
        out.append(f"<tr><td><span class='badge {r['status']}'>{r['status']}</span></td>"
                   f"<td>{esc(r['name'])}</td><td>{esc(r['detail'])}</td></tr>")
    out.append("</table></div>")

    if data.get("slowest"):
        out.append("<div class=card><h3>Slowest calls</h3><table><tr><th>ms</th><th>Status</th><th>Call</th></tr>")
        for s in data["slowest"]:
            out.append(f"<tr><td>{s['ms']}</td><td>{esc(s['status'])}</td><td><code>{esc(s['method'])} {esc(s['url'])}</code></td></tr>")
        out.append("</table></div>")

    for key, title in (("cookies", "Cookies (flags only, never values)"), ("headers", "Security headers on the home page"),
                       ("ai_service", "AI service, called directly")):
        rows = data["extra"].get(key)
        if rows:
            out.append(f"<div class=card><h3>{title}</h3><table><tr>" +
                       "".join(f"<th>{esc(k)}</th>" for k in rows[0].keys()) + "</tr>")
            for r in rows:
                out.append("<tr>" + "".join(f"<td>{esc(v)}</td>" for v in r.values()) + "</tr>")
            out.append("</table></div>")

    for sec in data["sections"]:
        out.append(f"<h2>{esc(sec['title'])} <span class=muted style='font-size:13px'>({sec['ms']} ms)</span></h2><div class=card>")
        for r in sec["results"]:
            out.append(f"<div><span class='badge {r['status']}'>{r['status']}</span> <b>{esc(r['name'])}</b> "
                       f"<span class=muted>{esc(r['detail'])}</span></div>")
        for a in sec["actions"]:
            err = f" <span class=bad>ERROR: {esc(a['error'])}</span>" if a.get("error") else ""
            out.append(f"<div class=action><b>{a['n']}. {esc(a['desc'])}</b> <span class=muted>"
                       f"{esc(a.get('from'))} &rarr; {esc(a.get('to'))} &middot; {a.get('ms')} ms</span>{err}")
            shots = ""
            for key, label in (("before", "before (clicked element outlined red)"), ("after", "after")):
                if a.get(key):
                    shots += f"<figure><a href='{esc(a[key])}'><img loading=lazy src='{esc(a[key])}'></a><figcaption>{label}</figcaption></figure>"
            if shots:
                out.append(f"<div class=shots>{shots}</div>")
            net = a.get("net", {"calls": [], "static_count": 0, "static_kb": 0})
            if net["calls"]:
                out.append("<table><tr><th>Method</th><th>Status</th><th>ms</th><th>Type</th><th>URL</th><th>Response starts with</th></tr>")
                for n in net["calls"]:
                    bad = " class=bad" if (n.get("status") or 0) >= 400 or n.get("failure") else ""
                    out.append(f"<tr><td>{esc(n['method'])}</td><td{bad}>{esc(n['status'] or n.get('failure'))}</td><td>{esc(n['ms'])}</td>"
                               f"<td>{esc(n['type'])}</td><td><code>{esc(short_path(n['url'], data['base']))}</code></td>"
                               f"<td><code>{esc(n['body'])}</code></td></tr>")
                out.append("</table>")
            out.append(f"<div class=muted>plus {net['static_count']} static files ({net['static_kb']} KB)</div>")
            if a.get("console"):
                out.append("<div class=bad>Console: " + esc(" | ".join(a["console"])) + "</div>")
            inv = a.get("inventory")
            if inv:
                t = inv.get("timing") or {}
                out.append("<details><summary>Page inventory: " + esc(inv.get("title")) +
                           (f" &middot; TTFB {t.get('ttfb_ms')} ms, load {t.get('load_ms')} ms" if t else "") +
                           (" &middot; <span class=bad>scrolls sideways</span>" if inv.get("overflowX") else "") + "</summary>")
                out.append("<p><b>Headings:</b> " + esc(" | ".join(inv.get("headings", []))) + "</p>")
                out.append("<p><b>Buttons:</b> " + esc(" | ".join(
                    b["text"] + (" (disabled)" if b["disabled"] else "") for b in inv.get("buttons", []))) + "</p>")
                out.append("<p><b>Fields:</b> " + esc(" | ".join(
                    f"{i['type']}:{i['name'] or i['placeholder']}" for i in inv.get("inputs", []))) + "</p>")
                out.append("<p><b>Links:</b> " + esc(" | ".join(
                    f"{l['text']} -> {l['href']}" for l in inv.get("links", []))) + "</p></details>")
            out.append("</div>")
        out.append("</div>")
    out.append("</main>")
    return "".join(out)


def build_data(rec, base):
    counts = {}
    for r in rec.results:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    all_calls = [n for s in rec.sections for a in s["actions"] for n in a["net"]["calls"]]
    slowest = sorted((n for n in all_calls if n.get("ms")), key=lambda n: -n["ms"])[:8]
    n_console = sum(len(a["console"]) for s in rec.sections for a in s["actions"])
    return {"base": base, "run": datetime.now().strftime("%Y-%m-%d %H:%M"), "counts": counts,
            "results": rec.results, "sections": rec.sections, "extra": rec.extra,
            "n_calls": len(all_calls), "n_shots": rec.n_shots, "n_console": n_console, "slowest": slowest}


def write_reports(rec, base, out_dir):
    data = build_data(rec, base)
    (out_dir / "report.html").write_text(render_html(data), encoding="utf-8")
    (out_dir / "report.json").write_text(json.dumps(data, indent=1, default=str), encoding="utf-8")
    lines = ["# Smoke test report", f"Site: {base}", f"Run: {data['run']}", "",
             "| Check | Result | Detail |", "| --- | --- | --- |"]
    for r in data["results"]:
        lines.append(f"| {r['name']} | {r['status']} | {r['detail'].replace('|', '/')} |")
    lines += ["", "  ".join(f"{k} {v}" for k, v in sorted(data["counts"].items())), "",
              "NOT TESTED by this script (do by hand): approve, return and reject with a reason, and the history entry each creates."]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    return data


# ----------------------------------------------------------------------------- main run
def main():
    ap = argparse.ArgumentParser(description="Detailed smoke test for the live Licence Desk site")
    ap.add_argument("--base-url", default="https://license-deck.vercel.app")
    ap.add_argument("--ai-url", default=os.environ.get("AI_SERVICE_URL", "https://license-deck-production.up.railway.app"))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--slowmo", type=int, default=0, help="milliseconds to slow each browser action")
    ap.add_argument("--ai-timeout", type=int, default=90)
    ap.add_argument("--trace", action="store_true", help="save Playwright traces (contain cookies, do not share)")
    ap.add_argument("--video", action="store_true", help="record video (do not share)")
    ap.add_argument("--no-inventory", dest="inventory", action="store_false", help="skip the page inventory")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")
    ai_url = args.ai_url.rstrip("/")

    from playwright.sync_api import sync_playwright

    username = os.environ.get("OFFICER_USERNAME") or input("Officer username: ")
    password = os.environ.get("OFFICER_PASSWORD") or getpass.getpass("Officer password: ")

    out_dir = Path("smoke-test-results") / datetime.now().strftime("%Y%m%d-%H%M%S")
    out_dir.mkdir(parents=True, exist_ok=True)
    R = Recorder(out_dir, base, args)
    state = {"signed_in": False, "app_open": False}

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not args.headed, slow_mo=args.slowmo)

        def new_ctx(width=1280, height=900, storage=None, name="ctx"):
            kw = {"viewport": {"width": width, "height": height}}
            if storage:
                kw["storage_state"] = storage
            if args.video:
                kw["record_video_dir"] = str(out_dir / "video" / name)
            ctx = browser.new_context(**kw)
            if args.trace:
                ctx.tracing.start(screenshots=True, snapshots=True)
            return ctx

        def end_ctx(ctx, name):
            if args.trace:
                try:
                    (out_dir / "trace").mkdir(exist_ok=True)
                    ctx.tracing.stop(path=str(out_dir / "trace" / f"{name}.zip"))
                except Exception:
                    pass
            ctx.close()

        # ======================= 1. AI service, called directly =======================
        with R.section("AI service (Railway), called directly"):
            req = pw.request.new_context()
            rows = []

            def call(method, path, **kw):
                t0 = time.time()
                try:
                    r = getattr(req, method)(ai_url + path, timeout=90000, **kw)
                    ms = round((time.time() - t0) * 1000)
                    body = redact(snippet(r.text(), 120))
                    rows.append({"call": f"{method.upper()} {path}", "status": r.status, "ms": ms, "response": body})
                    return r.status, ms
                except Exception as exc:  # noqa: BLE001
                    rows.append({"call": f"{method.upper()} {path}", "status": "error", "ms": round((time.time() - t0) * 1000),
                                 "response": str(exc).splitlines()[0][:120]})
                    return None, None

            st, ms = call("get", "/health")
            R.result("AI service /health answers", "PASS" if st == 200 else "FAIL",
                     f"HTTP {st}, {ms} ms (first call, includes any cold start)")
            st2, ms2 = call("get", "/health")
            if st2 == 200:
                R.result("AI service warm response time", "PASS" if ms2 < 1500 else "WARN", f"{ms2} ms")
            st3, _ = call("post", "/analyze")  # no files on purpose: should be a clean 4xx, never a crash
            if st3 is None:
                R.result("AI service /analyze rejects an empty request cleanly", "FAIL", "no response")
            elif 400 <= st3 < 500:
                R.result("AI service /analyze rejects an empty request cleanly", "PASS", f"HTTP {st3}")
            elif st3 >= 500:
                R.result("AI service /analyze rejects an empty request cleanly", "FAIL", f"HTTP {st3} (server error on bad input)")
            else:
                R.result("AI service /analyze rejects an empty request cleanly", "WARN", f"HTTP {st3}")
            R.extra["ai_service"] = rows
            req.dispose()

        # ======================= 2. Home page (signed out) =======================
        anon = new_ctx(name="anon")
        home = anon.new_page()
        R.watch(home)
        with R.section("Home page (signed out)"):
            resp_holder = {}
            R.act(home, "Open home page", lambda: resp_holder.setdefault("r", home.goto(base, wait_until="domcontentloaded", timeout=60000)))
            resp = resp_holder.get("r")
            text = body_text(home)
            R.result("Home page loads", "PASS" if resp and resp.status < 400 else "FAIL", f"HTTP {resp.status if resp else 'none'}")
            if resp:
                R.extra["headers"] = analyze_headers(resp.headers)
            R.shot(home, "home full page", full=True)
            R.result("Home page is the latest version", "FAIL" if "Start an application" in text else "PASS",
                     "still shows 'Start an application' (links to /apply, which is not built)" if "Start an application" in text else "no 'Start an application' button")
            bad = home.locator("a[href$='/apply'], a[href*='/apply?']").count()
            R.result("No link to the unbuilt /apply page", "FAIL" if bad else "PASS", f"{bad} link(s)" if bad else "")
            missing = [t for t in ("Sign in", "Track an application") if t not in text]
            R.result("Home has Sign in + Track links", "FAIL" if missing else "PASS", f"missing {missing}" if missing else "")

            gu = home.get_by_role("button", name="ગુજરાતી")
            if gu.count():
                R.act(home, "Click ગુજરાતી (switch to Gujarati)", lambda: gu.first.click(), locator=gu)
                n = len(GUJARATI.findall(body_text(home)))
                R.result("Gujarati toggle works on home page", "PASS" if n > 30 else "FAIL", f"{n} Gujarati characters")
                en = home.get_by_role("button", name="English")
                if en.count():
                    R.act(home, "Click English (switch back)", lambda: en.first.click(), locator=en)
            else:
                R.result("Gujarati toggle works on home page", "FAIL", "button not found")

        # ======================= 3. Signed out dashboard =======================
        with R.section("Dashboard while signed out"):
            ctx = new_ctx(name="anon-dashboard")
            pg = ctx.new_page()
            R.watch(pg)
            R.act(pg, "Open /dashboard without signing in", lambda: pg.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
            time.sleep(3)
            leaks = leaked_names(body_text(pg))
            R.result("Dashboard hides data when signed out", "FAIL" if leaks else "PASS",
                     f"names visible: {leaks[:3]}" if leaks else f"ended on {short_path(pg.url, base) or '/'}")
            end_ctx(ctx, "anon-dashboard")

        # ======================= 4. Officer sign-in =======================
        officer = new_ctx(name="officer")
        op = officer.new_page()
        R.watch(op)
        with R.section("Officer sign-in"):
            R.act(op, "Open /login/officer", lambda: op.goto(base + "/login/officer", wait_until="domcontentloaded", timeout=60000))
            user_in = op.locator("input:not([type=password]):not([type=hidden]):not([type=checkbox])").first
            pass_in = op.locator("input[type=password]").first
            if not (pass_in.count() and user_in.count()):
                R.result("Officer sign-in form found", "FAIL", "username/password fields not found")
            else:
                R.act(op, "Type the officer username", lambda: user_in.fill(username), locator=user_in)
                R.act(op, "Type the password (hidden in the report)", lambda: pass_in.fill(password), locator=pass_in)
                sub = find_submit(op)
                if not sub.count():
                    R.result("Officer sign-in", "FAIL", "no submit button")
                else:
                    t0 = time.time()
                    R.act(op, "Click the sign-in button", lambda: (sub.first.click(), op.wait_for_url(re.compile(r"/dashboard"), timeout=30000)),
                          locator=sub)
                    if "/dashboard" in op.url:
                        state["signed_in"] = True
                        R.result("Officer sign-in", "PASS", f"reached dashboard in {round(time.time() - t0, 1)} s")
                    else:
                        alert = op.locator("[role=alert]")
                        msg = alert.first.inner_text() if alert.count() else snippet(body_text(op), 120)
                        R.result("Officer sign-in", "FAIL", f"did not reach the dashboard. Page says: '{snippet(msg, 120)}'")
            rows, problems = analyze_cookies(officer.cookies())
            R.extra["cookies"] = rows
            if rows:
                R.result("Session cookie flags (HttpOnly + Secure)", "FAIL" if problems else "PASS",
                         "; ".join(problems[:2]) if problems else f"{len(rows)} cookie(s), all HttpOnly and Secure")
            else:
                R.result("Session cookie flags (HttpOnly + Secure)", "INFO", "no cookies found")

        # ======================= 5. Dashboard with data =======================
        with R.section("Dashboard (signed in)"):
            if not state["signed_in"]:
                R.result("Dashboard shows pending applications", "SKIP", "not signed in")
            else:
                waited = wait_until_loaded(op, 40)
                text = body_text(op)
                R.shot(op, "dashboard full page", full=True)
                found = [n for n in QUEUE_NAMES if n in text]
                if len(found) == len(QUEUE_NAMES):
                    R.result("Dashboard shows the 7 pending applications", "PASS", f"data visible after {waited} s")
                elif found:
                    R.result("Dashboard shows the 7 pending applications", "WARN", f"{len(found)} of 7 visible (data may have changed)")
                else:
                    R.result("Dashboard shows the 7 pending applications", "FAIL", f"none visible. Page says: '{snippet(text)}'")
                gu = op.get_by_role("button", name="ગુજરાતી")
                if gu.count():
                    R.act(op, "Click ગુજરાતી on the dashboard", lambda: gu.first.click(), locator=gu)
                    t = body_text(op)
                    n = len(GUJARATI.findall(t))
                    R.result("Dashboard is translated to Gujarati", "PASS" if n > 80 else "FAIL", f"{n} Gujarati characters")
                    over = op.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
                    R.result("Gujarati dashboard fits the screen", "FAIL" if over else "PASS", "scrolls sideways" if over else "")
                    en = op.get_by_role("button", name="English")
                    if en.count():
                        R.act(op, "Click English on the dashboard", lambda: en.first.click(), locator=en)
                flt = op.locator("select")
                if flt.count():
                    try:
                        R.act(op, "Filter by status: Rejected", lambda: flt.first.select_option(label="Rejected"), locator=flt)
                        t = body_text(op)
                        R.result("Status filter works", "PASS" if "Chirag Zaveri" in t else "WARN",
                                 "Rejected filter shows Chirag Zaveri" if "Chirag Zaveri" in t else "Chirag Zaveri not shown")
                        R.act(op, "Reset the filter", lambda: flt.first.select_option(index=0))
                    except Exception as exc:  # noqa: BLE001
                        R.result("Status filter works", "WARN", str(exc).splitlines()[0][:120])

        # ======================= 6. Open an application =======================
        with R.section("Application review page"):
            if not state["signed_in"]:
                R.result("Open an application", "SKIP", "not signed in")
            else:
                if "/dashboard" in op.url and op.url.rstrip("/").split("/")[-1] != "dashboard":
                    op.goto(base + "/dashboard")
                    wait_until_loaded(op, 30)
                links = op.locator("a[href*='/dashboard/']")
                target = None
                for i in range(links.count()):
                    if "Hetal Shah" in (links.nth(i).inner_text() or ""):
                        target = links.nth(i)
                        break
                if target is None and links.count():
                    target = links.first
                if target is None:
                    row = op.get_by_text("Hetal Shah").first
                    if row.count():
                        R.act(
                            op,
                            "Click the row for Hetal Shah (#3)",
                            lambda: (row.click(), op.wait_for_url(re.compile(r"/dashboard/\d+$"), timeout=30000),
                                     op.locator(".review-heading").wait_for(state="visible", timeout=30000)),
                            locator=row,
                        )
                    else:
                        R.result("Open an application", "FAIL", "no application link or row found")
                else:
                    href = target.get_attribute("href") or ""
                    expected_url = re.compile(re.escape(href) + r"/?$") if href else re.compile(r"/dashboard/\d+$")
                    row = target.locator("xpath=ancestor::tr")
                    click_target = row.locator("td").nth(1) if row.count() and row.locator("td").count() > 1 else target
                    R.act(
                        op,
                        "Click the application row",
                        lambda: (click_target.click(), op.wait_for_url(expected_url, timeout=30000),
                                 op.locator(".review-heading").wait_for(state="visible", timeout=30000)),
                        locator=click_target,
                    )
                text = body_text(op)
                R.shot(op, "application page full", full=True)
                is_detail_url = re.search(r"/dashboard/\d+/?$", op.url) is not None
                has_review_heading = op.locator(".review-heading h1").count() == 1
                ok = is_detail_url and has_review_heading and "Loading" not in text
                R.result("Application page loads", "PASS" if ok else "FAIL",
                         f"{short_path(op.url, base)} with review content" if ok else f"on {short_path(op.url, base)}, missing review page content: '{snippet(text)}'")
                state["app_open"] = ok
                if ok:
                    has_hist = op.locator(".review-history-card .history-list li").count() > 0 and re.search(r"history|ઇતિહાસ", text, re.I) is not None
                    R.result("History section is shown", "PASS" if has_hist else "WARN", "" if has_hist else "no 'History' text on the page")
                    images = op.locator(".review-documents-card img")
                    image_states = images.evaluate_all("imgs => imgs.map(img => img.complete && img.naturalWidth > 0)")
                    docs_ok = len(image_states) >= 2 and all(image_states)
                    R.result("Documents/photos are shown", "PASS" if docs_ok else "WARN",
                             f"{sum(image_states)} of {len(image_states)} document image(s) loaded" if image_states else "no document previews found")

        # ======================= 7. AI checks =======================
        with R.section("AI checks on an application"):
            if not state["app_open"]:
                R.result("Run AI checks", "SKIP", "no application page open")
            else:
                btn = op.get_by_role("button", name=re.compile(r"run ai|ai check", re.I))
                if not btn.count():
                    R.result("Run AI checks button", "FAIL", "button not found on the application page")
                else:
                    history = op.locator(".review-history-card .history-list li")
                    before_events = history.count()
                    t0 = time.time()
                    R.act(op, "Click 'Run AI checks'", lambda: btn.first.click(), locator=btn, settle_ms=3000)
                    outcome, woke, error_text = None, False, ""
                    while time.time() - t0 < args.ai_timeout:
                        page_text = body_text(op)
                        woke = woke or bool(re.search(r"waking up", page_text, re.I))
                        if history.count() > before_events and op.locator(".ai-results").count() > 0:
                            outcome = "evidence"
                            break
                        alerts = op.locator(".decision-card .decision-error[role='alert']")
                        if alerts.count():
                            error_text = alerts.last.inner_text().strip()
                        if error_text:
                            outcome = "error"
                            break
                        time.sleep(1)
                    took = round(time.time() - t0, 1)
                    R.act(op, f"Look at the result after {took} s", lambda: None, settle_ms=0)
                    if outcome == "evidence":
                        R.result("AI checks return evidence", "PASS", f"{took} s" + (" (service was waking up)" if woke else ""))
                    elif outcome == "error":
                        R.result("AI checks return evidence", "FAIL",
                                 f"after {took} s: '{snippet(error_text)}'")
                    else:
                        R.result("AI checks return evidence", "FAIL",
                                 f"no new AI history entry with evidence after {args.ai_timeout} s")

        # ======================= 8. Mobile =======================
        with R.section("Phone-sized screen (390 px)"):
            if not state["signed_in"]:
                R.result("Mobile layout", "SKIP", "not signed in")
            else:
                mctx = new_ctx(390, 844, storage=officer.storage_state(), name="mobile")
                mp = mctx.new_page()
                R.watch(mp)
                R.act(mp, "Open the dashboard on a phone-sized screen", lambda: mp.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
                wait_until_loaded(mp, 30)
                R.shot(mp, "mobile dashboard full", full=True)
                over = mp.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
                R.result("Dashboard fits a phone screen", "FAIL" if over else "PASS", "scrolls sideways" if over else "no sideways scrolling")
                small = mp.evaluate("""() => [...document.querySelectorAll('button,a')].filter(e => e.offsetWidth &&
                    (e.getBoundingClientRect().height < 32)).length""")
                R.result("Tap targets on phone", "PASS" if small <= 3 else "WARN", f"{small} buttons/links shorter than 32 px")
                end_ctx(mctx, "mobile")

        # ======================= 9. Applicant tracking =======================
        with R.section("Applicant tracking"):
            ctx = new_ctx(name="applicant")
            pg = ctx.new_page()
            R.watch(pg)
            R.act(pg, "Open /track", lambda: pg.goto(base + "/track", wait_until="domcontentloaded", timeout=60000))
            ok1 = fill_by_hint(pg, ("application", "id", "reference"), TRACK_ID)
            ok2 = fill_by_hint(pg, ("phone", "mobile", "tel"), TRACK_PHONE)
            if not (ok1 and ok2):
                R.result("Applicant tracking form", "FAIL", "could not find the application ID / phone fields")
            else:
                R.act(pg, "Type the sample application ID and phone", lambda: None)
                fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP)
                sub = find_submit(pg)
                if sub.count():
                    R.act(pg, "Submit the tracking form", lambda: sub.first.click(), locator=sub)
                if fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP):
                    sub = find_submit(pg)
                    if sub.count():
                        R.act(pg, "Enter the demo OTP and continue", lambda: sub.first.click(), locator=sub)
                time.sleep(2)
                t = body_text(pg)
                good = "Kavita" in t and re.search(r"history|ઇતિહાસ", t, re.I)
                R.result("Applicant sees status and history", "PASS" if good else "FAIL",
                         "" if good else f"did not reach a status page: '{snippet(t)}'")
            end_ctx(ctx, "applicant")

        # ======================= 10. Sign out =======================
        with R.section("Sign out"):
            if not state["signed_in"]:
                R.result("Sign out", "SKIP", "not signed in")
            else:
                op.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000)
                out = op.get_by_role("button", name=re.compile(r"sign out|log out|logout", re.I))
                if not out.count():
                    out = op.get_by_role("link", name=re.compile(r"sign out|log out|logout", re.I))
                if not out.count():
                    R.result("Sign out", "FAIL", "no sign-out control found")
                else:
                    R.act(op, "Click Sign out", lambda: out.first.click(), locator=out)
                    R.act(op, "Open /dashboard again after signing out", lambda: op.goto(base + "/dashboard", wait_until="domcontentloaded", timeout=60000))
                    time.sleep(3)
                    leaks = leaked_names(body_text(op))
                    R.result("Dashboard is locked after sign-out", "FAIL" if leaks else "PASS",
                             f"data still visible: {leaks[:3]}" if leaks else f"ended on {short_path(op.url, base) or '/'}")

        end_ctx(anon, "anon")
        end_ctx(officer, "officer")
        browser.close()

    # ---- whole-run checks
    with R.section("Whole-run checks"):
        calls = [n for s in R.sections for a in s["actions"] for n in a["net"]["calls"]]
        errs = [n for n in calls if (n.get("status") or 0) >= 500]
        R.result("No server errors (HTTP 5xx)", "FAIL" if errs else "PASS",
                 "; ".join(f"{e['status']} {short_path(e['url'], base)}" for e in errs[:3]) if errs else f"{len(calls)} calls checked")
        failed = [n for n in calls if n.get("failure")]
        R.result("No failed network requests", "WARN" if failed else "PASS",
                 "; ".join(short_path(f["url"], base) for f in failed[:3]) if failed else "")
        cons = [m for s in R.sections for a in s["actions"] for m in a["console"]]
        R.result("No console errors in the pages", "WARN" if cons else "PASS", " | ".join(cons[:3]) if cons else "")
        hdr = {h["header"]: h["present"] for h in R.extra.get("headers", [])}
        if hdr:
            miss = [k for k, v in hdr.items() if not v]
            R.result("Security headers", "INFO", "missing: " + ", ".join(miss) if miss else "all common headers present")

    data = write_reports(R, base, out_dir)
    c = data["counts"]
    print("\n" + "=" * 60)
    print("   ".join(f"{k} {c.get(k, 0)}" for k in ("PASS", "WARN", "FAIL", "INFO", "SKIP")))
    print(f"Open:  {out_dir / 'report.html'}")
    print(f"Send me: {out_dir / 'report.json'} (and the screenshots folder if you want me to look at the pages)")
    sys.exit(1 if c.get("FAIL") else 0)


if __name__ == "__main__":
    main()
