// This page connects schema-aligned Engineer routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Boxes, Building2, CalendarDays, ChevronsLeft, FileText, LayoutDashboard, ListChecks, Mail, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, PortalNotice, ReloadErrorBanner } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { day } from "../admin/demoData";
import { ENABLE_DEMO_ENGINEER_SWITCHER } from "../../services/demoConfig";
import { PendingBackendError } from "../../services/api/apiClient";
import {
  accountService,
  complaintService,
  fetchAllPages,
  inspectionService,
  inventoryService,
  messageService,
  projectService,
  taskService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewEngineerWorkspace } from "../../services/demoWorkspace";
import { engineerAccounts } from "./demoData";
import { Inspections, Materials, Messages, Overview, Projects, Reports, TasksAndCrew } from "./EngineerSections";
import EngineerDetails from "./EngineerDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./engineer.css";
import { deriveDisplayRef } from "../../services/api/mappers.js";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["Site Operations", [
    ["projects", "Assigned projects", "/projects", Building2],
    ["inspections", "Site inspections", "/inspections", CalendarDays],
    ["tasks", "Tasks & crew", "/tasks", ListChecks],
  ]],
  ["Materials & Progress", [
    ["materials", "Materials & stock", "/materials", Boxes],
    ["reports", "Project progress", "/reports", FileText],
  ]],
  ["Communication", [["messages", "Messages", "/messages", Mail]]],
  ["Account", [
    ["profile", "My profile", "/profile", UserRound],
    ["settings", "Settings", "/settings", Settings],
  ]],
];

const destinations = navigation.flatMap(([, items]) => items);
const pathFor = (section) => "/engineer" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  const markerId = useId() + "-marker";
  return (
    <div className="ws-portal-nav-wrap">
      <WorkspaceBrand role="Engineer" home="/engineer" close={close} />
      <nav aria-label="Engineer navigation">
        {navigation.map(([group, links]) => (
          <div key={group} className="ws-portal-nav-group">
            <span>{group}</span>
            {links.map(([section, label, , Icon]) => (
              <NavLink key={section} to={pathFor(section)} end onClick={close} title={collapsed ? label : undefined}>
                {({ isActive }) => (
                  <>
                    {isActive && <NavMarker id={markerId} />}
                    <Icon size={18} aria-hidden="true" /><span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      {toggle && (
        <button
          type="button"
          className="ws-portal-collapse"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronsLeft size={18} aria-hidden="true" /><span>Collapse sidebar</span>
        </button>
      )}
    </div>
  );
}

function searchRows(data) {
  return [
    ...data.assignedProjects.map((record) => ["projects", record.id, record.name, record.displayRef]),
    ...data.tasks.map((record) => ["tasks", record.id, record.name, record.displayRef]),
    ...data.inspections.map((record) => ["inspections", record.id, record.description, record.displayRef]),
    ...data.materialRequests.map((record) => ["materialRequests", record.id, deriveDisplayRef("PR", record.projectId), record.displayRef]),
    ...(data.complaints ?? []).map((record) => ["complaints", record.id, record.subject, record.displayRef]),
    ...data.conversations.map((record) => ["conversations", record.id, record.title, record.contact]),
  ];
}

export default function EngineerPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Engineer" allowDevUnauthenticated>
      {auth.mode === "api" ? <EngineerApiShell auth={auth} /> : <EngineerPreviewShell auth={auth} />}
    </ProtectedRoute>
  );
}

function EngineerApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    // Every page, so a long history is never silently cut off at the first one.
    const every = (list, params = {}) => fetchAllPages((page, pageSize) => list({ ...params, mode: "api", signal, page, pageSize }));
    // Engineers read no transfers (the server keeps them to administrators); each request line carries its own status.
    const [projPage, taskPage, inspPage, matPage, stockPage, pmrPage, threads, workerPage, engPage, contactPage, complaintPage] = await Promise.all([
      every(projectService.listProjects),
      every(taskService.listTasks),
      every(inspectionService.listInspections),
      every(inventoryService.listMaterials),
      every(inventoryService.listProjectStock),
      every(inventoryService.listProjectMaterialRequests),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      every(accountService.listAccounts, { role: "Worker", status: "Active" }),
      every(accountService.listAccounts, { role: "Engineer", status: "Active" }),
      messageService.listContacts({ mode: "api", signal }),
      every(complaintService.listComplaints),
    ]);
    // The projects list also holds projects where the engineer only supervises a task or conducts an inspection.
    const assignedProjects = projPage.items.filter((p) => p.leaderEngId === auth.user.userId);
    const assignedIds = new Set(assignedProjects.map((p) => p.id));
    const projectById = new Map(projPage.items.map((p) => [p.id, p]));
    const taskContextProjects = {};
    for (const p of projPage.items) {
      if (assignedIds.has(p.id)) continue;
      taskContextProjects[p.id] = {
        id: p.id, displayRef: p.displayRef, name: p.name, location: p.location, status: p.status,
        leaderEngId: p.leaderEngId, mainEngineerName: p.leaderEngName ?? "—",
      };
    }
    const matByCode = Object.fromEntries(matPage.items.map((m) => [m.code, m]));
    const tasks = taskPage.items.map((t) => ({
      ...t,
      status: t.taskStatus,
      scopeRole: assignedIds.has(t.projectId) ? "Main engineer" : "Task supervisor",
    }));
    const inspections = inspPage.items.map((i) => ({
      ...i,
      projectName: projectById.get(i.projectId)?.name ?? (i.projectId == null ? "No project yet" : deriveDisplayRef("PR", i.projectId)),
      // A visit booked from a work request has no project yet, so it takes place at the request's site.
      location: projectById.get(i.projectId)?.location ?? i.siteAddress ?? "—",
      conductorName: i.condEngineerName ?? "—",
    }));
    const materialRequests = pmrPage.items;
    const crew = workerPage.items.map((w) => ({
      userId: w.userId, name: w.name, skills: w.worker?.skills ?? "—",
      availability: Boolean(w.worker?.availability), taskId: w.worker?.taskId ?? null,
      assignmentDate: w.worker?.assignmentDate ?? null, accStatus: w.accStatus,
    }));
    return {
      engineer: {
        ...auth.user,
        id: auth.user.userId,
        specialization: auth.user.engineer?.specialization ?? "Engineering",
        yearsOfExp: auth.user.engineer?.yearsOfExp ?? 0,
        salary: auth.user.engineer?.salary ?? 0,
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      assignedProjects,
      taskContextProjects,
      tasks,
      inspections,
      materials: matPage.items,
      stocks: stockPage.items
        .filter((s) => assignedIds.has(s.projectId))
        .map((s) => ({
          ...s,
          materialName: matByCode[s.materialCode]?.name ?? s.materialCode,
          unit: matByCode[s.materialCode]?.unitOfMeasure ?? "",
        })),
      materialRequests,
      crew,
      // The assignment and task forms read the flat shape (availability and taskId at the top level).
      workers: crew,
      engineers: engPage.items.map((e) => ({ ...e, specialization: e.engineer?.specialization ?? "Engineer", yearsOfExp: e.engineer?.yearsOfExp ?? 0 })),
      conversations: threads,
      recipients: contactPage.items,
      complaints: complaintPage.items,
      activityItems: [
        ...tasks.filter((t) => t.isOverdue).map((t) => ({ id: `eng-act-t-${t.id}`, kind: "tasks", recordId: t.id, title: `${t.displayRef} overdue · ${t.name}`, date: t.deadlineDate })),
        ...inspections.filter((i) => i.status !== "Completed").map((i) => ({ id: `eng-act-i-${i.id}`, kind: "inspections", recordId: i.id, title: `${i.displayRef} scheduled inspection`, date: i.date })),
        ...materialRequests.filter((r) => r.status === "Pending").map((r) => ({ id: `eng-act-r-${r.id}`, kind: "materialRequests", recordId: r.id, title: `${r.displayRef} pending review`, date: r.date })),
      ].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    };
  }, [auth.user.userId]);

  if (resource.loading && !resource.data) return <WorkspaceGate kind="loading" />;
  // The full-page gate is only for a first load that failed; a failed reload keeps the page and shows a banner.
  if (resource.error && !resource.data) {
    return (
      <WorkspaceGate
        kind={resource.error.isPendingBackend ? "pending-backend" : "error"}
        detail={resource.error.message}
        secondaryAction={<button type="button" className="ad-secondary" onClick={resource.reload}>Retry connection</button>}
      />
    );
  }

  async function applyApi(command) {
    let result;
    if (command.action === "createTask") {
      const created = await taskService.createTask(command.values, { mode: "api" });
      if (command.values?.workerUserId) {
        // The task already exists at this point, so a failed assignment is reported without failing the whole form.
        try {
          await taskService.assignWorkerTask(Number(command.values.workerUserId), { taskId: created.id }, { mode: "api" });
        } catch (problem) {
          result = { notice: `Site task created, but the worker could not be assigned: ${problem?.message || "unknown error"}` };
        }
      }
    } else if (command.action === "updateTask") {
      await taskService.updateTask(command.id, { taskStatus: command.values?.taskStatus, description: command.values?.description }, { mode: "api" });
    } else if (command.action === "assignWorkerTask") {
      await taskService.assignWorkerTask(Number(command.values?.workerUserId ?? command.id), command.values, { mode: "api" });
    } else if (command.action === "requestWorkers") {
      await taskService.requestWorkers(command.id, command.values, { mode: "api" });
    } else if (command.action === "completeInspection") {
      // The estimated cost stays with the administrators; the engineer records notes and completes the visit.
      await inspectionService.updateInspection(command.id, { status: "Completed", notes: String(command.values?.notes ?? "").trim() }, { mode: "api" });
    } else if (command.action === "logConsumption") {
      await inventoryService.logProjectStockConsumption(command.values, { mode: "api", currentStock: command.currentStock });
    } else if (command.action === "submitMaterialRequest") {
      await inventoryService.createProjectMaterialRequest({ ...command.values, date: command.values?.date ?? day() }, { mode: "api" });
    } else if (command.action === "updateProjectCompletion") {
      await projectService.updateProject(command.id ?? command.values?.projectId, { completionPercent: Number(command.values?.completionPercent) }, { mode: "api" });
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({ subject: command.values?.subject, body: command.values?.body, compUserId: auth.user.userId }, { mode: "api" });
    } else if (command.action === "message") {
      const recipientId = Number(command.values?.recipientId ?? String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId,
        subject: command.values?.subject,
        body: command.values?.text,
      }, { mode: "api" });
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    await resource.reload();
    return result;
  }

  return (
    <EngineerShellView
      reloadError={resource.error}
      reloading={resource.loading}
      reload={resource.reload}
      account={resource.data.engineer}
      data={resource.data}
      apply={applyApi}
      canSwitchAccount={false}
      onSignOut={auth.signOut}
    />
  );
}

function EngineerPreviewShell({ auth }) {
  const initialId = auth.user?.role === "Engineer" ? auth.user.userId : engineerAccounts[0].userId;
  const [state, setState] = useState(() => createDemoWorkspace("engineer"));
  const [engineerId, setEngineerId] = useState(initialId);
  const data = viewEngineerWorkspace(state, engineerId);

  function applyPreview(command) {
    const next = executeDemoCommand("engineer", state, engineerId, command);
    setState(next);
  }

  return (
    <EngineerShellView
      account={data.engineer}
      data={data}
      apply={applyPreview}
      canSwitchAccount={auth.isDevPreview && ENABLE_DEMO_ENGINEER_SWITCHER}
      engineerId={engineerId}
      onSwitchEngineer={(id) => setEngineerId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function EngineerShellView({ reloadError, reloading, reload, account: sourceAccount, data, apply, canSwitchAccount, engineerId, onSwitchEngineer, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Engineer", sourceAccount);
  const { account, showHomeActivity } = model;

  const normalizedPath = pathname.replace(/\/$/, "");
  const isResetPassword = normalizedPath === "/engineer/reset-password";
  const destination = destinations.find(([, , suffix]) => "/engineer" + suffix === normalizedPath);
  const [section, title] = isResetPassword ? ["reset-password", "Reset password"] : (destination ?? ["unknown", "Page not found"]);

  useEffect(() => {
    document.title = title + " · WASLA Engineer Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setOverlay(null);
  }, [pathname]);

  function open(kind, id) {
    setNotice("");
    setOverlay({ kind, id });
  }

  async function runCommand(command, message) {
    const result = await apply(command);
    // An action can report its own outcome (a partial success) instead of the form's usual message.
    if (result?.notice) setNotice(result.notice);
    else if (message) setNotice(message);
  }

  const close = () => setOverlay(null);
  const props = { account, data, open, pathFor, apply: runCommand, showHomeActivity, notice };

  return (
    <div className="ws-app ws-portal en-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#en-main">Skip to main content</a>
      <aside className="ws-portal-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="ws-portal-workspace">
        <DashboardHeader
          key={account.userId} workspace="Engineer Portal" home="/engineer" title={title}
          getRows={() => searchRows(data)} searchSource={data} open={open} onNavigation={() => open("navigation")}
          messagesTo={pathFor("messages")} activityLabel="Field activity summary" onActivity={() => open("activity")} hasActivity={data.activityItems.length > 0}
          profile={{ avatar: account.avatar, initials: account.initials, name: account.name, subtitle: account.specialization + " engineer" }} profileLabel="Engineer profile menu"
        >
          <PortalAccountMenu pathFor={pathFor} accounts={engineerAccounts} currentId={engineerId}
            onSwitch={canSwitchAccount && onSwitchEngineer ? (id) => {
              onSwitchEngineer(id);
              setOverlay(null);
              setNotice("");
            } : undefined}
            onSignOut={onSignOut}
          />
        </DashboardHeader>

        <main className="ws-portal-main" id="en-main" tabIndex={-1}>
          {reloadError && <ReloadErrorBanner message={reloadError.message} retry={reload} busy={reloading} />}
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "projects" ? <Projects {...props} /> :
              section === "inspections" ? <Inspections {...props} /> :
              section === "tasks" ? <TasksAndCrew {...props} /> :
              section === "materials" ? <Materials {...props} /> :
              section === "reports" ? <Reports {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings", "reset-password"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
              <NestedNotFoundPanel homeTo="/engineer" homeLabel="Return to Engineer overview" />}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Engineer Portal</span>
            <span>© {new Date().getFullYear()} WASLA</span>
          </footer>
        </main>
      </div>

      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "Projects", icon: Building2, to: pathFor("projects") },
          { label: "Tasks", icon: ListChecks, to: pathFor("tasks"), count: data.tasks.filter((task) => task.isOverdue).length, countLabel: "overdue" },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Engineer navigation menu" close={close} drawer customHeader>
          <div className="ws-portal-mobile-nav"><Navigation close={close} /></div>
        </Dialog>
      )}
      {overlay?.kind === "activity" && (
        <Dialog title="Field activity summary" close={close} drawer>
          <div className="ad-detail-body">
            <p className="en-readonly-note">Recent overdue tasks, scheduled inspections, and pending material requests.</p>
            <ul className="ws-portal-activity">
              {data.activityItems.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <OpenLink onClick={() => open(entry.kind, entry.recordId)}>{entry.title}</OpenLink>
                    <small>{dateText(entry.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">No urgent field items right now.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "activity"].includes(overlay.kind) && (
        <EngineerDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
