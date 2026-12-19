import { Route, Routes } from "react-router-dom";
import { Dashboard } from "./Pages";
import { AuthBoundary, AuthCallback, Login, Protected } from "./Auth";
import { WorkspaceShell, WorkspaceSettings } from "./Workspace";
import { Projects, ProjectDetails } from "./Projects";
import { NewInvestigation, Investigation } from "./Investigations";
import { Settings, GitHubInstallBridge } from "./Settings";

export default function AuthenticatedRoutes() {
  return (
    <>
      <GitHubInstallBridge />
      <Routes>
        <Route element={<AuthBoundary />}>
          <Route path="/login" element={<Login />} />
          <Route path="/auth/confirm" element={<AuthCallback />} />
          <Route path="/auth/reset" element={<Login reset />} />
          <Route element={<Protected />}>
            <Route element={<WorkspaceShell />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/workspace" element={<WorkspaceSettings />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:id" element={<ProjectDetails />} />
              <Route
                path="/investigations/new"
                element={<NewInvestigation />}
              />
              <Route path="/investigations/:id" element={<Investigation />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<a href="/">Back to overview</a>} />
      </Routes>
    </>
  );
}
