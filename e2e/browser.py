"""Exercise the React client and Supabase JS SDK against isolated HTTP fixtures."""

from fixtures import API, CONFIG, Fixture
import os
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

expect.set_options(timeout=20000)

ROOT = Path(__file__).resolve().parents[1]
ADDRESS = "127.0.0.1"


def local_env(folder):
    return {
        "HOME": str(folder),
        "PATH": os.environ["PATH"],
        "NODE_ENV": "test",
        "DO_NOT_TRACK": "1",
    }


def port():
    with socket.socket() as sock:
        sock.bind((ADDRESS, 0))
        return sock.getsockname()[1]


@contextmanager
def run(command, cwd, env, url=None):
    with subprocess.Popen(
        command, cwd=cwd, env=env, stdout=subprocess.DEVNULL
    ) as process:
        try:
            if url:
                for _ in range(120):
                    if process.poll() is not None:
                        raise RuntimeError(f"{command[0]} exited before startup")
                    try:
                        with urllib.request.urlopen(url, timeout=1) as response:
                            if response.status == 200:
                                break
                    except OSError:
                        time.sleep(0.1)
                else:
                    raise RuntimeError(f"Service did not become ready at {url}")
            yield process
        finally:
            process.terminate()
            process.wait(timeout=10)


@contextmanager
def frontend(config=None, api=""):
    with tempfile.TemporaryDirectory() as tmp:
        web_port = port()
        origin = f"http://{ADDRESS}:{web_port}"
        env = local_env(tmp)
        env.update(
            VITE_SUPABASE_URL=config["API_URL"] if config else "",
            VITE_SUPABASE_ANON_KEY=config["ANON_KEY"] if config else "",
            VITE_API_URL=api,
        )
        # Isolate both Vite cache and env from a concurrently running developer server.
        setup = """
          import { createServer } from 'vite';
          const server = await createServer({
            envDir:false, cacheDir:process.env.HOME + '/vite',
            server:{host:'127.0.0.1', port:Number(process.argv[1]),strictPort:true,hmr:false}
          });
          await server.listen();
        """
        with run(
            ["node", "--input-type=module", "-e", setup, str(web_port)],
            ROOT / "apps/web",
            env,
            origin,
        ):
            yield origin


def setup_errors(browser):
    with frontend() as origin:
        page = browser.new_page(viewport={"width": 375, "height": 812})
        for path in ("/login", "/dashboard"):
            page.goto(origin + path)
            expect(page.get_by_role("alert")).to_contain_text("VITE_SUPABASE_URL")
            expect(page.get_by_role("alert")).to_contain_text("VITE_SUPABASE_ANON_KEY")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.close()
        print("PASS missing web configuration on login and dashboard", flush=True)


def sign_in(page, origin):
    email = f"dev-{secrets.token_hex(5)}@example.com"
    password = secrets.token_urlsafe(20)
    page.goto(origin + "/dashboard")
    expect(page).to_have_url(origin + "/login")
    page.get_by_role("button", name="Create account").click()
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Password", exact=True).fill(password)
    page.get_by_role("button", name="Create account").click()
    expect(page.locator("dl dd")).to_have_text(["0", "0", "0"])
    page.reload()
    expect(page.get_by_text(email, exact=True)).to_be_visible()
    page.get_by_role("button", name="Sign out").click()
    page.wait_for_url(origin + "/")
    page.goto(origin + "/login")
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Password", exact=True).fill(password + "wrong")
    page.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.get_by_role("alert")).to_contain_text("Email or password did not match")
    page.get_by_label("Password", exact=True).fill(password)
    with page.expect_response(
        lambda r: r.url.endswith("/dashboard") and r.request.method == "GET"
    ) as response:
        page.get_by_role("button", name="Sign in", exact=True).click()
    assert response.value.status == 200
    expect(page.locator("dl dd")).to_have_text(["0", "0", "0"])
    print(
        "PASS route guard, registration, session persistence, logout, bad and good login, dashboard",
        flush=True,
    )


def install(page, origin):
    page.get_by_role("link", name="Integrations", exact=True).click()
    page.get_by_role("button", name="Install GitHub App").click()
    page.wait_for_url(origin + "/settings?integration=github_connected")
    expect(page.get_by_role("button", name="Disconnect GitHub")).to_be_visible()

    for key, label in (("openai", "API key"), ("vercel", "Access token")):
        page.get_by_role("combobox", name="Provider").select_option(key)
        page.get_by_label(label, exact=True).fill(secrets.token_hex(24))
        with page.expect_response(
            lambda r: r.url.endswith("/credentials") and r.request.method == "POST"
        ) as res:
            page.get_by_role("button", name="Verify and save").click()
        assert res.value.status == 200, f"Credential save failed for {key}"
        expect(page.get_by_label(label, exact=True)).to_have_value("")
    print("PASS GitHub redirect and credential forms (fixtures)", flush=True)


def investigate(page, origin, fixture):
    page.get_by_role("link", name="Projects", exact=True).click()
    page.get_by_label("Project name").fill("Test build")
    page.get_by_role("button", name="Create project").click()
    expect(page.get_by_role("heading", name="Test build")).to_be_visible()
    project = page.url.split("/")[-1]
    page.get_by_role("combobox", name="Authorized repository").select_option(
        "team/fixture"
    )
    page.get_by_role("button", name="Connect repository").click()
    expect(page.get_by_text("Update build")).to_be_visible()
    page.locator("select[name=vercelProjectId]").select_option("prj_abc123")
    page.get_by_label("Project name").fill("Compiler test")
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_role("heading", name="Compiler test")).to_be_visible()
    page.get_by_role("button", name="Inspect dpl_abc").click()
    expect(page.get_by_text("Compile stage failed")).to_be_visible()
    page.get_by_role("button", name="View build events").click()
    expect(page.get_by_text("Compiler exited with code 2")).to_be_visible()
    print(
        "PASS project-scoped Vercel deployment list, failure details and build events (fixtures)",
        flush=True,
    )
    page.get_by_role("link", name="New investigation").click()
    expect(page.locator("select[name=projectId]")).to_have_value(project)
    page.get_by_label("Investigation type").select_option("build")
    page.get_by_label("What happened?").fill("Why did the build fail?")
    with page.expect_response(
        lambda r: r.url.endswith("/investigations") and r.request.method == "POST"
    ) as res:
        page.get_by_role("button", name="Start investigation").click()
    assert res.value.status == 202
    expect(page.get_by_text("Compilation error", exact=True)).to_be_visible(
        timeout=20000
    )
    page.locator("summary").filter(has_text="Cited").click()
    expect(page.locator("pre:visible")).to_contain_text("Compiler exited with code 2")
    page.get_by_label("Mark resolved").check()
    page.get_by_role("button", name="Save review").click()
    expect(page.get_by_text("Resolved", exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_text("Compilation error", exact=True)).to_be_visible()
    expect(page.get_by_label("Mark resolved")).to_be_checked()
    page.goto(origin + "/dashboard")
    expect(page.locator("dl dd")).to_have_text(["1", "1", "0"])
    print(
        "PASS project create/connect/update, queued report UI, cited evidence, review and reload",
        flush=True,
    )

    other = "other"
    fixture.workspaces.append(dict(id=other, name="Other", role="owner"))
    page.reload()
    page.get_by_role("combobox", name="Workspace").select_option(other)
    expect(page.locator("dl dd")).to_have_text(["0", "0", "0"])
    print("PASS workspace switch and scoped dashboard refresh", flush=True)


def workflow(browser):
    with frontend(CONFIG, API) as origin:
        page = browser.new_page()
        fixture = Fixture(origin)
        errors = []
        page.on("pageerror", lambda e: errors.append(type(e).__name__))
        page.route("https://**/*", fixture.route)
        page.set_default_timeout(12000)
        sign_in(page, origin)
        install(page, origin)
        investigate(page, origin, fixture)
        assert ("POST", "/auth/v1/logout") in fixture.seen
        assert not errors, errors
        page.close()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--setup-only", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        setup_errors(chrome)
        if not args.setup_only:
            workflow(chrome)
        chrome.close()
