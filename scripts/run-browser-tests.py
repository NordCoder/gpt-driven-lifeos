"""Start isolated fixture processes and execute both real-browser suites."""
from contextlib import contextmanager
from pathlib import Path
import os
import select
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "test-results" / "browser"

@contextmanager
def fixture(script, *args):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with (OUTPUT / (Path(script).stem + ".log")).open("w") as log:
        process = subprocess.Popen(
            ["node", script, *args], cwd=ROOT, stdout=subprocess.PIPE,
            stderr=log, text=True, bufsize=1,
        )
        try:
            readable, _, _ = select.select([process.stdout], [], [], 30)
            if not readable:
                raise RuntimeError("Fixture startup timed out: " + script)
            url = process.stdout.readline().strip()
            if not url.startswith("http://127.0.0.1:"):
                raise RuntimeError("Fixture failed to start: " + script + "; see " + log.name)
            yield url
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()

def run(script, url, *args):
    subprocess.run([sys.executable, script, url, *args], cwd=ROOT, check=True,
                   env={**os.environ, "BROWSER_ARTIFACTS": str(OUTPUT)})

if "--record-composer-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/record-composer-acceptance.py", url)
elif "--attachments-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui", "--attachments") as url:
        run("scripts/lifeos-attachments-browser.py", url)
elif "--habits-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-habits-browser.py", url)
elif "--desktop-task-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-desktop-task-browser.py", url)
elif "--spinner-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-spinner-browser.py", url)
elif "--mobile-task-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-mobile-task-browser.py", url)
elif "--stage5-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-stage5-browser.py", url)
elif "--stage4-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui", "--integrations", "--automations") as url:
        run("scripts/lifeos-stage4-browser.py", url)
elif "--stage3-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-stage3-browser.py", url)
elif "--webkit-only" in sys.argv:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-lists-browser.py", url, "--webkit")
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-webkit-smoke.py", url)
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-workspace-browser.py", url)
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/note-versions-browser.py", url)
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-duration-browser.py", url)
else:
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-lists-browser.py", url)
    with fixture("scripts/browser-fixture.mjs") as url:
        run("scripts/browser-smoke.py", url)
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-browser-performance.py", url)
        run("scripts/lifeos-browser-smoke.py", url)
    with fixture("scripts/lifeos-ui-browser-fixture.mjs", "--active-ui") as url:
        run("scripts/lifeos-progressive-browser.py", url)
