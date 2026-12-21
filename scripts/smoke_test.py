#!/usr/bin/env python3
"""
Smoke test for the deployed Licence Desk site, run in a real browser.

SETUP (once):
    pip install playwright
    playwright install chromium

RUN:
    export OFFICER_USERNAME="Manoj Tiwari"
    export OFFICER_PASSWORD="manoj@1234"
    python3 scripts/smoke_test.py
    # or against another URL / with a visible browser:
    python3 scripts/smoke_test.py --base-url https://license-deck.vercel.app --headed

This script is READ-ONLY with one exception: "Run AI checks" saves one AI event in the
application's history. It never approves, returns or rejects anything.

It writes a report and screenshots to ./smoke-test-results/<timestamp>/ and exits with
code 1 if any check FAILED.
"""
import argparse
import getpass
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

ALL_NAMES = [
    "Kavita Patel", "Jignesh Desai", "Hetal Shah", "Mehul Mehta", "Pooja Solanki",
    "Rakesh Chauhan", "Nirali Parmar", "Bhavesh Rana", "Dhara Joshi", "Kunal Trivedi",
    "Sejal Gandhi", "Vishal Vyas", "Krupa Modi", "Tejas Bhatt", "Riddhi Thakkar",
    "Harsh Kapadia", "Mansi Rathod", "Parth Dave", "Foram Vora", "Chirag Zaveri",
]
# The 7 applications that should be in the officer queue on freshly seeded data
QUEUE_NAMES = [
    "Pooja Solanki", "Kavita Patel", "Rakesh Chauhan", "Jignesh Desai",
    "Nirali Parmar", "Mehul Mehta", "Hetal Shah",
]
GUJARATI = re.compile(r"[\u0A80-\u0AFF]")

# Demo applicant for the tracking page (public sample data)
TRACK_ID = "LD-KAVITA-PATEL-2001"
TRACK_PHONE = "9000000001"
TRACK_OTP = "123456"

results = []  # (name, status, detail)


def record(name, status, detail=""):
    results.append((name, status, detail))
    icon = {"PASS": "PASS", "FAIL": "FAIL", "WARN": "WARN", "SKIP": "SKIP"}[status]
    print(f"[{icon}] {name}" + (f" - {detail}" if detail else ""), flush=True)


def leaked_names(text):
    return [n for n in ALL_NAMES if n in text]


def snippet(text, n=160):
    return re.sub(r"\s+", " ", text).strip()[:n]


def settle(page, timeout=15000):
    """Wait for the page to go quiet, but never fail if it does not."""
    try:
        page.wait_for_load_state("networkidle", timeout=timeout)
    except Exception:
        pass


def goto(page, url):
    resp = page.goto(url, wait_until="domcontentloaded", timeout=60000)
    settle(page)
    return resp


def body_text(page):
    try:
        return page.inner_text("body")
    except Exception:
        return ""


def run_check(name, fn):
    """Run one check; an unexpected exception becomes a FAIL instead of stopping the run."""
    try:
        fn()
    except Exception as exc:  # noqa: BLE001
        record(name, "FAIL", f"unexpected error: {str(exc)[:200]}")


def fill_by_hint(page, hints, value):
    """Fill the first visible input whose name/id/placeholder/label matches one of the hints."""
    inputs = page.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio])")
    for i in range(inputs.count()):
        el = inputs.nth(i)
        try:
            if not el.is_visible() or el.input_value() != "":
                continue
            blob = " ".join(
                (el.get_attribute(a) or "") for a in ("name", "id", "placeholder", "aria-label", "autocomplete")
            ).lower()
            if any(h in blob for h in hints):
                el.fill(value)
                return True
        except Exception:
            continue
    return False


def click_submit(page):
    btn = page.locator("button[type=submit]")
    if btn.count():
        btn.first.click()
        return True
    btn = page.get_by_role("button", name=re.compile(r"sign in|log in|continue|submit|verify|track|view|next", re.I))
    if btn.count():
        btn.first.click()
        return True
    return False


def main():
    ap = argparse.ArgumentParser(description="Smoke test for the live Licence Desk site")
    ap.add_argument("--base-url", default="https://license-deck.vercel.app")
    ap.add_argument("--headed", action="store_true", help="show the browser window")
    ap.add_argument("--ai-timeout", type=int, default=90, help="seconds to wait for AI checks (cold start can be ~1 min)")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")

    username = os.environ.get("OFFICER_USERNAME") or input("Officer username: ")
    password = os.environ.get("OFFICER_PASSWORD") or getpass.getpass("Officer password: ")

    out_dir = Path("smoke-test-results") / datetime.now().strftime("%Y%m%d-%H%M%S")
    out_dir.mkdir(parents=True, exist_ok=True)
    server_errors = []
    page_errors = []

    def shot(page, name):
        try:
            page.screenshot(path=str(out_dir / f"{name}.png"), full_page=True)
        except Exception:
            pass

    def watch(page):
        page.on("pageerror", lambda e: page_errors.append(str(e)[:150]))
        page.on("response", lambda r: server_errors.append(f"{r.status} {r.url}") if r.status >= 500 else None)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not args.headed)

        # ---------- 1-2. Home page (signed out) ----------
        anon = browser.new_context(viewport={"width": 1280, "height": 900})
        home = anon.new_page()
        watch(home)

        def t_home():
            resp = goto(home, base)
            text = body_text(home)
            shot(home, "01-home")
            if resp is None or resp.status >= 400:
                record("Home page loads", "FAIL", f"HTTP {resp.status if resp else 'no response'}")
                return
            record("Home page loads", "PASS", f"HTTP {resp.status}")
            if "Start an application" in text:
                record("Home page is the latest version", "FAIL",
                       "still shows 'Start an application' (links to /apply, which does not exist). Fix not deployed yet?")
            else:
                record("Home page is the latest version", "PASS", "no 'Start an application' button")
            missing = [t for t in ("Sign in", "Track an application") if t not in text]
            record("Home page has Sign in + Track links", "FAIL" if missing else "PASS",
                   f"missing: {missing}" if missing else "")

        run_check("Home page", t_home)

        def t_apply_link():
            href_bad = home.locator("a[href$='/apply'], a[href*='/apply?']").count()
            record("No link to the unbuilt /apply page", "FAIL" if href_bad else "PASS",
                   f"{href_bad} link(s) to /apply" if href_bad else "")

        run_check("No /apply link", t_apply_link)

        def t_language():
            btn = home.get_by_role("button", name="ગુજરાતી")
            if not btn.count():
                record("Gujarati toggle works", "FAIL", "language button not found")
                return
            btn.first.click()
            time.sleep(1)
            n = len(GUJARATI.findall(body_text(home)))
            shot(home, "02-home-gujarati")
            record("Gujarati toggle works", "PASS" if n > 30 else "FAIL", f"{n} Gujarati characters on page")
            eng = home.get_by_role("button", name="English")
            if eng.count():
                eng.first.click()

        run_check("Language toggle", t_language)

        # ---------- 3. Dashboard while signed out ----------
        def t_anon_dashboard():
            ctx = browser.new_context()
            pg = ctx.new_page()
            watch(pg)
            goto(pg, base + "/dashboard")
            time.sleep(3)
            text = body_text(pg)
            shot(pg, "03-dashboard-signed-out")
            leaks = leaked_names(text)
            if leaks:
                record("Dashboard hides data when signed out", "FAIL", f"applicant names visible: {leaks[:3]}")
            else:
                record("Dashboard hides data when signed out", "PASS", f"ended on {pg.url.replace(base, '') or '/'}")
            ctx.close()

        run_check("Signed-out dashboard", t_anon_dashboard)

        # ---------- 4. Officer sign-in ----------
        officer = browser.new_context(viewport={"width": 1280, "height": 900})
        op = officer.new_page()
        watch(op)
        state = {"signed_in": False}

        def t_signin():
            goto(op, base + "/login/officer")
            shot(op, "04-officer-login")
            user_in = op.locator("input:not([type=password]):not([type=hidden]):not([type=checkbox])").first
            pass_in = op.locator("input[type=password]").first
            if not pass_in.count() or not user_in.count():
                record("Officer sign-in", "FAIL", "login form fields not found")
                return
            user_in.fill(username)
            pass_in.fill(password)
            if not click_submit(op):
                record("Officer sign-in", "FAIL", "no submit button found")
                return
            try:
                op.wait_for_url(re.compile(r"/dashboard"), timeout=30000)
                settle(op)
                state["signed_in"] = True
                record("Officer sign-in", "PASS")
            except Exception:
                alert = op.locator("[role=alert]")
                msg = alert.first.inner_text() if alert.count() else snippet(body_text(op))
                shot(op, "04-officer-login-failed")
                record("Officer sign-in", "FAIL",
                       f"did not reach dashboard. Page says: '{snippet(msg, 120)}'. "
                       "If it says not configured/error, the OFFICER_* and session secret variables are probably missing on Vercel.")

        run_check("Officer sign-in", t_signin)

        # ---------- 5. Dashboard with data ----------
        def t_dashboard():
            if not state["signed_in"]:
                record("Dashboard shows pending applications", "SKIP", "not signed in")
                return
            if "/dashboard" not in op.url:
                goto(op, base + "/dashboard")
            for _ in range(30):  # up to ~30 s for the 'Loading applications' text to go away
                if "Loading applications" not in body_text(op):
                    break
                time.sleep(1)
            text = body_text(op)
            shot(op, "05-dashboard")
            found = [n for n in QUEUE_NAMES if n in text]
            if len(found) == len(QUEUE_NAMES):
                record("Dashboard shows pending applications", "PASS", "all 7 expected applicants are visible")
            elif found:
                record("Dashboard shows pending applications", "WARN",
                       f"{len(found)} of 7 expected applicants visible (data may have changed since seeding)")
            else:
                record("Dashboard shows pending applications", "FAIL",
                       f"no expected applicants visible. Page says: '{snippet(text)}'. "
                       "Probably DATABASE_URL is missing or the hosted database is empty (run the seed).")

        run_check("Dashboard data", t_dashboard)

        # ---------- 6. Open an application ----------
        app_url = {"url": None}

        def t_open_app():
            if not state["signed_in"]:
                record("Open an application", "SKIP", "not signed in")
                return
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
                    row.click()
                else:
                    record("Open an application", "FAIL", "no application link or row found on the dashboard")
                    return
            else:
                target.click()
            settle(op)
            time.sleep(2)
            text = body_text(op)
            shot(op, "06-application")
            app_url["url"] = op.url
            ok = leaked_names(text) and len(text) > 300
            record("Open an application", "PASS" if ok else "FAIL",
                   op.url.replace(base, "") if ok else f"page looks empty: '{snippet(text)}'")

        run_check("Open application", t_open_app)

        # ---------- 7. AI checks ----------
        def t_ai():
            if not app_url["url"]:
                record("AI checks", "SKIP", "no application open")
                return
            btn = op.get_by_role("button", name=re.compile(r"run ai|ai check", re.I))
            if not btn.count():
                record("AI checks", "FAIL", "'Run AI checks' button not found")
                return
            before = body_text(op)
            start = time.time()
            btn.first.click()
            outcome = None
            woke = False
            while time.time() - start < args.ai_timeout:
                time.sleep(2)
                t = body_text(op)
                if re.search(r"waking up", t, re.I):
                    woke = True
                if re.search(r"unavailable", t, re.I) and t != before:
                    outcome = "unavailable"
                    break
                if re.search(r"sharpness|blurry|photo is clear|name match|date of birth match|mismatch", t, re.I) and t != before:
                    outcome = "evidence"
                    break
            took = round(time.time() - start)
            shot(op, "07-ai-checks")
            if outcome == "evidence":
                record("AI checks return evidence", "PASS", f"{took}s" + (" (service was waking up)" if woke else ""))
            elif outcome == "unavailable":
                record("AI checks return evidence", "WARN",
                       f"shows 'AI checks unavailable' after {took}s. Expected until the AI service is deployed and AI_SERVICE_URL is set.")
            else:
                record("AI checks return evidence", "FAIL", f"nothing happened within {args.ai_timeout}s")

        run_check("AI checks", t_ai)

        # ---------- 8. History ----------
        def t_history():
            if not app_url["url"]:
                record("History is shown", "SKIP", "no application open")
                return
            t = body_text(op)
            has = re.search(r"history|ઇતિહાસ", t, re.I) is not None
            record("History is shown", "PASS" if has else "WARN",
                   "" if has else "no 'History' section found on the application page")

        run_check("History", t_history)

        # ---------- 9. Mobile layout ----------
        def t_mobile():
            if not state["signed_in"]:
                record("Mobile layout (dashboard)", "SKIP", "not signed in")
                return
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, storage_state=officer.storage_state())
            pg = ctx.new_page()
            watch(pg)
            goto(pg, base + "/dashboard")
            for _ in range(20):
                if "Loading applications" not in body_text(pg):
                    break
                time.sleep(1)
            wide = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            shot(pg, "09-dashboard-mobile")
            record("Mobile layout (dashboard)", "FAIL" if wide else "PASS",
                   "page scrolls sideways on a phone-sized screen" if wide else "no sideways scrolling at 390px")
            ctx.close()

        run_check("Mobile", t_mobile)

        # ---------- 10. Applicant tracking ----------
        def t_track():
            ctx = browser.new_context()
            pg = ctx.new_page()
            watch(pg)
            goto(pg, base + "/track")
            shot(pg, "10-track-form")
            filled = fill_by_hint(pg, ("application", "id", "reference"), TRACK_ID)
            filled_phone = fill_by_hint(pg, ("phone", "mobile", "tel"), TRACK_PHONE)
            if not (filled and filled_phone):
                record("Applicant tracking", "FAIL", "could not find the application ID / phone fields")
                ctx.close()
                return
            fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP)
            click_submit(pg)
            settle(pg)
            time.sleep(2)
            # Some designs ask for the OTP on a second step
            if fill_by_hint(pg, ("otp", "code", "pin"), TRACK_OTP):
                click_submit(pg)
                settle(pg)
                time.sleep(2)
            text = body_text(pg)
            shot(pg, "10-track-result")
            ok = "Kavita" in text or re.search(r"status|history", text, re.I)
            record("Applicant tracking", "PASS" if ok else "FAIL",
                   "" if ok else f"did not reach a status page: '{snippet(text)}'")
            ctx.close()

        run_check("Applicant tracking", t_track)

        # ---------- 11. Sign out ----------
        def t_signout():
            if not state["signed_in"]:
                record("Sign out", "SKIP", "not signed in")
                return
            goto(op, base + "/dashboard")
            out = op.get_by_role("button", name=re.compile(r"sign out|log out|logout", re.I))
            if not out.count():
                out = op.get_by_role("link", name=re.compile(r"sign out|log out|logout", re.I))
            if not out.count():
                record("Sign out", "FAIL", "no sign-out button found")
                return
            out.first.click()
            settle(op)
            time.sleep(2)
            goto(op, base + "/dashboard")
            time.sleep(3)
            leaks = leaked_names(body_text(op))
            record("Sign out", "FAIL" if leaks else "PASS",
                   f"data still visible after sign-out: {leaks[:3]}" if leaks else "dashboard locked again after sign-out")

        run_check("Sign out", t_signout)

        browser.close()

    # ---------- Server errors seen along the way ----------
    if server_errors:
        record("No server errors (HTTP 5xx) during the run", "FAIL", "; ".join(sorted(set(server_errors))[:3]))
    else:
        record("No server errors (HTTP 5xx) during the run", "PASS")
    if page_errors:
        record("No JavaScript errors in the pages", "WARN", "; ".join(sorted(set(page_errors))[:3]))
    else:
        record("No JavaScript errors in the pages", "PASS")

    # ---------- Report ----------
    counts = {s: sum(1 for r in results if r[1] == s) for s in ("PASS", "WARN", "FAIL", "SKIP")}
    lines = ["# Smoke test report", f"Site: {base}", f"Run: {datetime.now():%Y-%m-%d %H:%M}", ""]
    lines += ["| Check | Result | Detail |", "| --- | --- | --- |"]
    for name, status, detail in results:
        lines.append(f"| {name} | {status} | {detail.replace('|', '/')} |")
    lines += ["", f"PASS {counts['PASS']}  WARN {counts['WARN']}  FAIL {counts['FAIL']}  SKIP {counts['SKIP']}", "",
              "NOT TESTED by this script (do these by hand): approving, returning and rejecting an application "
              "with a reason, and checking the decision appears in the history."]
    (out_dir / "report.md").write_text("\n".join(lines))
    print("\n" + "=" * 50)
    print(f"PASS {counts['PASS']}   WARN {counts['WARN']}   FAIL {counts['FAIL']}   SKIP {counts['SKIP']}")
    print(f"Report and screenshots: {out_dir}")
    sys.exit(1 if counts["FAIL"] else 0)


if __name__ == "__main__":
    main()