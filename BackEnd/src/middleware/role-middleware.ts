import { Request, Response, NextFunction } from "express";
import { UserRole } from "../enum/enum";
import { securityLog } from "../utils/security-log";


export function allowRoles(...roles: UserRole[]) {

    return (request: Request, response: Response, next: NextFunction): void => {
        const user = request.user;
        if (!user) {
            response.sendStatus(401);
            return;
        }
        if (!roles.includes(user.role)) {
            securityLog("access_denied", request, { role: user.role, required: roles });
            response.status(403).json({ message: "אין לך הרשאה לפעולה הזו" });
            return;
        }
        next();
    }
}


/**
 * System roles with department-wide project visibility (not project_members-scoped).
 * admin  = + users CRUD, delete project/client
 * manager = create/edit projects & team assignment, clients, invoices, hiring, load map,
 *           plan/info edits, edit any team task/update — without user-admin / delete rules
 * employee = project_members only; own/created task field edits; own update edits
 * (Distinct from project_members.member_role = manager = project lead label.)
 */
export function isPrivileged(role: UserRole): boolean {
    return role === UserRole.Admin || role === UserRole.Manager;
}
