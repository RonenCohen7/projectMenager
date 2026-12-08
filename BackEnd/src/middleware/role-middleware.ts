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


export function isAdmin(role: UserRole): boolean {
    return role === UserRole.Admin;
}


/**
 * Elevated actor (admin | manager) for actions on projects they can access.
 * Does NOT grant department-wide project visibility — only admin bypasses project_members.
 * manager = manage team on admin-assigned projects (docs, tasks, project edit) without user-admin / deletes.
 * employee = membership-scoped; own/created task field edits; own update edits.
 * (Distinct from project_members.member_role = manager = project lead label.)
 */
export function isPrivileged(role: UserRole): boolean {
    return role === UserRole.Admin || role === UserRole.Manager;
}


/** Only admin lists/opens every project without project_members. */
export function seesAllProjects(role: UserRole): boolean {
    return role === UserRole.Admin;
}
