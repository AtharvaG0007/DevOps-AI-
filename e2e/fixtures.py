"""Network fixtures for the Chromium journey. Only test origins are intercepted."""

import secrets
from urllib.parse import urlsplit, parse_qs
from uuid import uuid4

AUTH = "https://auth.example.invalid"
API = "https://app.example.invalid/api/v1"
CONFIG = {"API_URL": AUTH, "ANON_KEY": "test-only-public"}


class Fixture:
    def __init__(self, origin):
        self.origin = origin
        self.session = None
        self.user = {"id": str(uuid4())}
        self.workspace = {"id": str(uuid4()), "name": "CI team", "role": "owner"}
        self.workspaces = [self.workspace]
        self.project = None
        self.providers = set()
        self.result = None
        self.seen = set()

    def route(self, route):
        request = route.request
        url = urlsplit(request.url)
        method = request.method
        path = url.path.removeprefix("/api/v1")
        headers = {
            "Access-Control-Allow-Origin": self.origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers": request.headers.get(
                "access-control-request-headers", "*"
            ),
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PATCH, DELETE",
        }
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=headers)
        self.seen.add((method, path))
        body = request.post_data_json or {}
        if url.hostname == "github.com":
            state = parse_qs(url.query)["state"][0]
            assert state == self.state
            self.providers.add("github")
            return route.fulfill(
                status=302,
                headers={
                    "Location": self.origin + "/settings?integration=github_connected"
                },
            )
        if url.hostname == "auth.example.invalid":
            headers["X-Supabase-Api-Version"] = "2024-01-01"
            headers["Access-Control-Expose-Headers"] = "X-Supabase-Api-Version"
            if path == "/auth/v1/signup":
                self.user["email"] = body["email"]
                self.password = body["password"]
            if path in ("/auth/v1/signup", "/auth/v1/token"):
                if (
                    body["password"] != self.password
                    or body["email"] != self.user["email"]
                ):
                    return route.fulfill(
                        status=400,
                        json={
                            "code": "invalid_credentials",
                            "message": "Invalid credentials",
                        },
                        headers=headers,
                    )
                self.session = secrets.token_urlsafe()
                return route.fulfill(
                    json={
                        "access_token": self.session,
                        "refresh_token": secrets.token_urlsafe(),
                        "token_type": "bearer",
                        "expires_in": 3600,
                        "user": self.user,
                    },
                    headers=headers,
                )
            if path == "/auth/v1/logout":
                self.session = None
                return route.fulfill(status=204, headers=headers)
        if (
            not self.session
            or request.headers.get("authorization") != "Bearer " + self.session
        ):
            return route.fulfill(
                status=401, headers=headers, json={"error": "Unauthorized"}
            )
        workspace = request.headers.get("x-workspace-id")
        if path != "/workspaces" and workspace not in [
            w["id"] for w in self.workspaces
        ]:
            return route.fulfill(
                status=403, headers=headers, json={"error": "Invalid workspace"}
            )
        if path.startswith("/vercel/deployments"):
            assert parse_qs(url.query)["projectId"] == [
                self.project["vercel_project_id"]
            ]
        data = self.api(path, method, body, workspace)
        if data is None:
            return route.fulfill(
                status=404, headers=headers, json={"error": "Unavailable"}
            )
        route.fulfill(
            status=202 if path == "/investigations" and method == "POST" else 200,
            headers=headers,
            json=data,
        )

    def api(self, path, method, body, workspace):
        if path == "/workspaces":
            return {"user": self.user, "workspaces": self.workspaces, "profile": None}
        if path == "/dashboard":
            own = workspace == self.workspace["id"]
            return dict(
                workspace=self.workspace,
                user=self.user,
                projectCount=int(own and bool(self.project)),
                investigationCount=int(own and bool(self.result)),
                failedCount=0,
                notifications=[],
                activity=[],
                recentActivity=[],
                projectHealth=[],
                recentInvestigations=[],
                integrations=[],
            )
        if path == "/integrations/health":
            return {
                "providers": [
                    dict(
                        provider=p,
                        status="verified" if p in self.providers else "disconnected",
                    )
                    for p in ("github", "openai", "supabase", "vercel")
                ]
            }
        if path == "/settings":
            return {"role": "owner", "credentials": [], "integrations": []}
        if path == "/mcp-tokens":
            return {"tokens": []}
        if path == "/github/install":
            self.state = secrets.token_hex()
            return {
                "url": "https://github.com/apps/fixture/installations/new?state="
                + self.state
            }
        if path == "/settings/credentials":
            assert len(body["apiKey"]) >= 12
            self.providers.add(body["provider"])
            return {"ok": True}
        if path == "/projects" and method == "POST":
            self.project = dict(
                id=str(uuid4()), name=body["name"], repository_full_name=None
            )
            return {"project": self.project}
        if path == "/projects":
            return {
                "projects": [self.project] if self.project else [],
                "total": int(bool(self.project)),
            }
        if self.project and path == "/projects/" + self.project["id"]:
            if method == "PATCH":
                for key, dest in (
                    ("repositoryFullName", "repository_full_name"),
                    ("name", "name"),
                    ("vercelProjectId", "vercel_project_id"),
                ):
                    if key in body:
                        self.project[dest] = body[key]
            return {"project": self.project, "investigations": []}
        if path == "/github/repos" and "github" in self.providers:
            return {
                "repositories": [
                    dict(id=1, full_name="team/fixture", default_branch="main")
                ]
            }
        if path.endswith("/branches"):
            return {"branches": [{"name": "main"}]}
        if path.endswith("/commits"):
            return {"commits": [dict(sha="7" * 40, message="Update build")]}
        if path == "/vercel/projects" and "vercel" in self.providers:
            return {"projects": [dict(id="prj_abc123", name="fixture")]}
        if path.startswith("/vercel/deployments") and method == "GET":
            assert "vercel" in self.providers
            deployment = dict(
                id="dpl_abc",
                projectId="prj_abc123",
                name="fixture",
                url="fixture.example.invalid",
                createdAt=1750000000000,
            )
            if path == "/vercel/deployments":
                return {"deployments": [dict(deployment, state="ERROR", branch="main")]}
            if path == "/vercel/deployments/dpl_abc":
                return {
                    "deployment": dict(
                        deployment,
                        readyState="ERROR",
                        errorMessage="Compile stage failed",
                    )
                }
            if path == "/vercel/deployments/dpl_abc/events":
                return {
                    "events": [
                        dict(
                            type="stderr",
                            text="Compiler exited with code 2",
                            created=1750000000100,
                        )
                    ]
                }
        if path == "/investigations" and method == "POST":
            assert self.project["vercel_project_id"] == "prj_abc123"
            assert (
                body["projectId"] == self.project["id"]
                and body["kind"] == "build"
                and body["question"]
            )
            self.result = dict(id=str(uuid4()), status="queued", **body)
            return self.result
        if self.result and path == "/investigations/" + self.result["id"]:
            if method == "PATCH":
                if body["resolved"]:
                    self.result["resolved_at"] = "2025-06-01"
                return {"investigation": self.result}
            if self.result["status"] == "queued":
                self.result["status"] = "completed"
                return {
                    "investigation": dict(self.result, status="queued"),
                    "evidence": [],
                    "events": [],
                }
            return {
                "investigation": self.result,
                "events": [],
                "evidence": [
                    dict(
                        id="e1",
                        label="Build",
                        source="vercel",
                        excerpt="Compiler exited with code 2",
                    )
                ],
                "finding": dict(
                    probable_cause="Compilation error",
                    interpretation="Nonzero exit status.",
                    confidence=0.8,
                    actions=["Check compiler output"],
                    limitations=["Missing trace"],
                    evidence_ids=["e1"],
                ),
            }
