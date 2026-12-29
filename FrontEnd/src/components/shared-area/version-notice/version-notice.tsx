import "./version-notice.css";
import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Button, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import type { RootState } from "../../redux/store";
import { authService } from "../../service/authService";


type AppVersion = typeof __APP_VERSION__;


//After a deploy, open tabs are asked to refresh (or to log in again when the release requires it)
export function VersionNotice() {

    const session = useSelector((state: RootState) => state.auth.expiresAt);
    const [latest, setLatest] = useState<AppVersion | null>(null);
    const [dismissed, setDismissed] = useState<string | null>(null);


    useEffect(() => {
        let active = true;

        async function check() {
            try {
                const response = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: "no-store" });
                if (!response.ok) return;
                const version = await response.json() as AppVersion;
                if (active && version?.build) setLatest(version.build === __APP_VERSION__.build ? null : version);
            } catch {
                //offline or in the middle of a deploy - try again later
            }
        }

        const onVisible = () => { if (document.visibilityState === "visible") check(); };
        const timer = setInterval(check, 60_000);
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("focus", check);
        return () => {
            active = false;
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("focus", check);
        };
    }, []);


    if (!latest || dismissed === latest.build) return null;

    const relogin = !!session && latest.sessionEpoch !== __APP_VERSION__.sessionEpoch;

    async function apply() {
        if (relogin) {
            await authService.logout();
            window.location.assign(`${import.meta.env.BASE_URL}login`);
        } else {
            window.location.reload();
        }
    }


    return (
        <div className="version-notice" role="status" dir="rtl">
            <div>
                <strong>עודכנה גרסה</strong>
                <span>{relogin ? "כדי להמשיך לעבוד בגרסה החדשה צריך להתחבר מחדש." : "כדאי לרענן את הדף כדי לקבל את הגרסה החדשה."}</span>
            </div>
            <Button variant="contained" size="small" onClick={apply}>{relogin ? "התחברות מחדש" : "רענון"}</Button>
            <IconButton size="small" aria-label="סגירה" onClick={() => setDismissed(latest.build)}><CloseIcon fontSize="small" /></IconButton>
        </div>
    );
}
