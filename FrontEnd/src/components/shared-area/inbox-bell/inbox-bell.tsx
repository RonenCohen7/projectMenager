import "./inbox-bell.css";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, IconButton, Popover, Tooltip } from "@mui/material";
import NotificationsNoneOutlinedIcon from "@mui/icons-material/NotificationsNoneOutlined";
import { inboxService, type InboxItem } from "../../service/inboxService";
import { notificationService } from "../../service/notificationService";


function when(value: number): string {
    const date = new Date(Number(value));
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
}


export function InboxBell() {

    const items = useSyncExternalStore(inboxService.subscribe, inboxService.getItems);
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const navigate = useNavigate();
    const unread = items.filter(item => !item.isRead).length;

    useEffect(() => {
        inboxService.load().catch(() => undefined);
        return () => inboxService.clear();
    }, []);


    function read(id?: number) {
        inboxService.markRead(id).catch(err => notificationService.error(err));
    }

    function open(item: InboxItem) {
        if (!item.isRead) read(item.idNotification);
        setAnchor(null);
        navigate("/tasks");
    }


    return (
        <>
            <Tooltip title="התראות">
                <IconButton className="inbox-bell" aria-label={unread ? `התראות, ${unread} חדשות` : "התראות"} onClick={e => setAnchor(e.currentTarget)}>
                    <Badge badgeContent={unread} color="error" max={99}>
                        <NotificationsNoneOutlinedIcon />
                    </Badge>
                </IconButton>
            </Tooltip>

            <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }} transformOrigin={{ vertical: "top", horizontal: "left" }}>
                <div className="inbox" dir="rtl">
                    <div className="inbox-head">
                        <strong>התראות</strong>
                        {unread > 0 && <Button size="small" onClick={() => read()}>סימון הכל כנקרא</Button>}
                    </div>
                    {!items.length && <p className="inbox-empty">אין התראות</p>}
                    <div className="inbox-list">
                        {items.map(item => (
                            <button type="button" key={item.idNotification} className={`inbox-item${item.isRead ? "" : " unread"}`} onClick={() => open(item)}>
                                <span>{item.message}</span>
                                <small>{when(item.createdAt)}</small>
                            </button>
                        ))}
                    </div>
                </div>
            </Popover>
        </>
    );
}
