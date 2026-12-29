import { Navigate, Route, Routes } from "react-router-dom";
import { UserRole } from "../../models/enum";
import { AuthGuard } from "../../user-area/auth-guard/auth-guard";
import { Login } from "../../user-area/login/login";
import { UserList } from "../../user-area/user-list/user-list";
import { ClientList } from "../../customer-area/client-list/client-list";
import { ProjectList } from "../../project-area/project-list/project-list";
import { KanbanBoard } from "../../project-area/kanban-board/kanban-board";
import { StatusMeeting } from "../../project-area/status-meeting/status-meeting";
import { TaskList } from "../../task-area/task-list/task-list";
import { Agenda } from "../../task-area/agenda/agenda";
import { InvoiceList } from "../../invoice-area/invoice-list/invoice-list";
import { WorkPlan } from "../../plan-area/work-plan/work-plan";
import { InfoList } from "../../info-area/info-list/info-list";
import { StaffList } from "../../staff-area/staff-list/staff-list";
import { LoadMap } from "../../staff-area/load-map/load-map";
import { HoursList } from "../../project-area/hours-list/hours-list";
import { Home } from "../../pages-area/home/home";


const adminOnly = [UserRole.Admin];


export function Routing() {
    return (
        <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />

            <Route path="/projects" element={<AuthGuard><ProjectList tab="active" /></AuthGuard>} />
            <Route path="/hours" element={<AuthGuard roles={adminOnly}><HoursList /></AuthGuard>} />
            <Route path="/leads" element={<AuthGuard roles={adminOnly}><ProjectList tab="lead" /></AuthGuard>} />
            <Route path="/done" element={<AuthGuard><ProjectList tab="done" /></AuthGuard>} />
            <Route path="/meeting" element={<AuthGuard><StatusMeeting /></AuthGuard>} />
            <Route path="/board" element={<AuthGuard><KanbanBoard /></AuthGuard>} />
            <Route path="/tasks" element={<AuthGuard><TaskList /></AuthGuard>} />
            <Route path="/agenda" element={<AuthGuard roles={adminOnly}><Agenda /></AuthGuard>} />
            <Route path="/plan" element={<AuthGuard roles={adminOnly}><WorkPlan /></AuthGuard>} />
            <Route path="/info" element={<AuthGuard roles={adminOnly}><InfoList /></AuthGuard>} />

            {/* Management pages are admin-only; managers still load clients inside the project form */}
            <Route path="/clients" element={<AuthGuard roles={adminOnly}><ClientList /></AuthGuard>} />
            <Route path="/invoices" element={<AuthGuard roles={adminOnly}><InvoiceList /></AuthGuard>} />
            <Route path="/staff" element={<AuthGuard roles={adminOnly}><StaffList /></AuthGuard>} />
            <Route path="/load-map" element={<AuthGuard roles={adminOnly}><LoadMap /></AuthGuard>} />

            <Route path="/users" element={<AuthGuard roles={adminOnly}><UserList /></AuthGuard>} />

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
