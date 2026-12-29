import { dal } from "../utils/dal";
import { appConfig } from "../utils/app-config";
import { isEmail } from "../utils/sanitize";
import { TaskModel } from "../models/task-model";
import { TokenUser } from "../models/user-model";
import { UserRole } from "../enum/enum";
import { isPrivileged } from "../middleware/role-middleware";
import { mailService } from "./mail-service";
import { liveService } from "./live-service";


export const NEW_TASK_SUBJECT = "התקבלה משימה חדשה במערכת";

interface NotificationModel {
    idNotification: number;
    idTask: number | null;
    message: string;
    isRead: boolean;
    createdAt: number;
}


function escapeHtml(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}


//Link to the tasks page, including a path prefix such as /pm (taken from COOKIE_PATH=/pm/api)
function tasksLink(): string | null {
    if (!appConfig.frontendUrl) return null;
    const prefix = (process.env.COOKIE_PATH || "/api").replace(/\/api\/?$/, "");
    return `${appConfig.frontendUrl.replace(/\/$/, "")}${prefix}/tasks`;
}


class NotificationService {

    public async ensureSchema(): Promise<void> {
        await dal.execute(`
            CREATE TABLE IF NOT EXISTS notifications (
                id_notification INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                id_user INT UNSIGNED NOT NULL,
                id_task INT UNSIGNED NULL,
                id_actor INT UNSIGNED NULL,
                message VARCHAR(700) NOT NULL,
                is_read BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_notifications_user (id_user, created_at),
                CONSTRAINT fk_notifications_user FOREIGN KEY (id_user) REFERENCES users(id_user) ON DELETE CASCADE,
                CONSTRAINT fk_notifications_task FOREIGN KEY (id_task) REFERENCES tasks(id_task) ON DELETE CASCADE,
                CONSTRAINT fk_notifications_actor FOREIGN KEY (id_actor) REFERENCES users(id_user) ON DELETE SET NULL
            )
        `);
    }


    //Only my own notifications, and only while the task is still mine
    public async getMine(user: TokenUser): Promise<NotificationModel[]> {
        return await dal.execute(`
            SELECT n.id_notification AS idNotification, n.id_task AS idTask, n.message, n.is_read AS isRead, UNIX_TIMESTAMP(n.created_at) * 1000 AS createdAt
            FROM notifications n
            LEFT JOIN tasks t ON t.id_task = n.id_task
            WHERE n.id_user = ? AND (n.id_task IS NULL OR t.id_owner = n.id_user)
            ORDER BY n.created_at DESC, n.id_notification DESC
            LIMIT 30
        `, [user.idUser]) as NotificationModel[];
    }


    public async markRead(user: TokenUser, id?: number): Promise<void> {
        if (id) await dal.execute(`UPDATE notifications SET is_read = TRUE WHERE id_user = ? AND id_notification = ?`, [user.idUser, id]);
        else await dal.execute(`UPDATE notifications SET is_read = TRUE WHERE id_user = ? AND is_read = FALSE`, [user.idUser]);
    }


    //Admin/manager gave a task to an employee -> in-app notification + email.
    //Never throws: the task is already saved.
    public async notifyTaskAssigned(task: TaskModel, actor: TokenUser): Promise<void> {
        try {
            if (!isPrivileged(actor.role) || !task.idOwner || Number(task.idOwner) === Number(actor.idUser)) return;

            const users = await dal.execute(
                `SELECT id_user AS idUser, first_name AS firstName, email, role, is_active AS isActive FROM users WHERE id_user IN (?, ?)`,
                [task.idOwner, actor.idUser]
            ) as { idUser: number, firstName: string, email: string, role: UserRole, isActive: boolean }[];

            const owner = users.find(u => u.idUser === Number(task.idOwner));
            if (!owner || !owner.isActive || owner.role !== UserRole.Employee) return;

            const from = users.find(u => u.idUser === Number(actor.idUser))?.firstName ?? "";
            const project = [task.clientName, task.projectName].filter(Boolean).join(" · ");
            const message = `משימה חדשה${from ? ` מ${from}` : ""}: ${task.taskText}${project ? ` (${project})` : ""}`.slice(0, 700);

            try {
                await dal.execute(
                    `INSERT INTO notifications (id_user, id_task, id_actor, message) VALUES (?, ?, ?, ?)`,
                    [owner.idUser, task.idTask, actor.idUser, message]
                );
                liveService.sendToUser(owner.idUser, { resource: "notifications", origin: null });
            } catch (err: any) {
                console.error(`Task notification failed (task ${task.idTask}): ${err?.code || err?.message}`);
            }

            //Email in the background - a slow or failing mail server does not hold up the task
            void this.sendTaskMail(owner, from, project, task).catch((err: any) => {
                console.error(`Task email failed (task ${task.idTask}, user ${owner.idUser}): ${err?.code || err?.message}`);
            });
        } catch (err: any) {
            console.error(`Task notification failed (task ${task.idTask}): ${err?.code || err?.message}`);
        }
    }


    private async sendTaskMail(owner: { idUser: number, firstName: string, email: string }, from: string, project: string, task: TaskModel): Promise<void> {
        const email = (owner.email || "").trim().toLowerCase();
        if (!isEmail(email) || email.endsWith("@change.me")) return; //placeholder addresses from the old import

        const due = task.dueDate ? task.dueDate.slice(0, 10).split("-").reverse().join("/") : "";
        const link = tasksLink();
        const lines: [string, string][] = [["משימה", task.taskText]];
        if (project) lines.push(["פרויקט", project]);
        if (from) lines.push(["נשלחה על ידי", from]);
        if (due) lines.push(["תאריך יעד", due]);

        if (!mailService.isConfigured() && appConfig.isDevelopment) {
            console.log(`[DEV] Task email skipped (no SMTP) for user ${owner.idUser}, task ${task.idTask}: ${NEW_TASK_SUBJECT}`);
            return;
        }

        const html = `
            <div dir="rtl" style="font-family: Arial, sans-serif; text-align: right; color: #16212C;">
                <h2>${NEW_TASK_SUBJECT}</h2>
                <p>שלום ${escapeHtml(owner.firstName)},</p>
                ${lines.map(([label, value]) => `<p><b>${label}:</b> ${escapeHtml(value)}</p>`).join("")}
                ${link ? `<p><a href="${escapeHtml(link)}">לצפייה במשימות</a></p>` : ""}
            </div>
        `;
        const text = `${NEW_TASK_SUBJECT}\nשלום ${owner.firstName},\n${lines.map(([label, value]) => `${label}: ${value}`).join("\n")}${link ? `\n${link}` : ""}`;

        await mailService.send(email, NEW_TASK_SUBJECT, html, text);
    }
}


export const notificationService = new NotificationService();
