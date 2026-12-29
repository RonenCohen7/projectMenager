import express, { NextFunction, Request, Response } from "express";
import { notificationService } from "../services/notifications-service";
import { verifyToken } from "../middleware/verify-token";


class NotificationController {

    public readonly router = express.Router();

    public constructor() {
        this.router.get("/api/notifications", verifyToken, this.getMine);
        this.router.patch("/api/notifications/read", verifyToken, this.markRead);
        this.router.patch("/api/notifications/:id/read", verifyToken, this.markRead);
    }

    private async getMine(request: Request, response: Response, next: NextFunction): Promise<void> {
        try {
            response.json(await notificationService.getMine(request.user!));
        } catch (err) {
            next(err);
        }
    }

    private async markRead(request: Request, response: Response, next: NextFunction): Promise<void> {
        try {
            await notificationService.markRead(request.user!, request.params.id ? Number(request.params.id) || -1 : undefined);
            response.sendStatus(204);
        } catch (err) {
            next(err);
        }
    }
}

export const notificationController = new NotificationController();
