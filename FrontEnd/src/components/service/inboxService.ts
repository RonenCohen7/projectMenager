import axios from "axios";
import { appConfig } from "../utils/app-config";
import { notificationService } from "./notificationService";


export type InboxItem = { idNotification: number, idTask: number | null, message: string, isRead: boolean, createdAt: number };


//In-app notifications of the logged-in user
class InboxService {

    private readonly url = appConfig.baseUrl + "notifications";
    private items: InboxItem[] = [];
    private seen: Set<number> | null = null;
    private listeners = new Set<() => void>();


    public subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    public getItems = () => this.items;

    private set(items: InboxItem[]): void {
        this.items = items;
        this.listeners.forEach(listener => listener());
    }

    public clear(): void {
        this.seen = null;
        this.set([]);
    }

    public async load(): Promise<void> {
        const { data } = await axios.get<InboxItem[]>(this.url);
        //A notification that arrives while the app is open also pops up
        if (this.seen) {
            const fresh = data.filter(item => !item.isRead && !this.seen!.has(item.idNotification));
            if (fresh.length === 1) notificationService.info(fresh[0].message, { autoClose: 6000 });
            else if (fresh.length > 1) notificationService.info(`התקבלו ${fresh.length} משימות חדשות`, { autoClose: 6000 });
        }
        this.seen = new Set([...(this.seen ?? []), ...data.map(item => item.idNotification)]);
        this.set(data);
    }

    public async markRead(id?: number): Promise<void> {
        this.set(this.items.map(item => !id || item.idNotification === id ? { ...item, isRead: true } : item));
        await axios.patch(id ? `${this.url}/${id}/read` : `${this.url}/read`);
    }

}

export const inboxService = new InboxService();
