import "./task-row.css";
import { useState } from "react";
import { useSelector } from "react-redux";
import { IconButton, MenuItem, Select, TextField, Tooltip } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import UndoIcon from "@mui/icons-material/Undo";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import type { RootState } from "../../redux/store";
import type { TaskDto, TaskModel } from "../../models/task-model";
import { Priority, externalOwnerLabel, priorityLabel } from "../../models/enum";
import { dueBucket, fmtDate, isPrivileged } from "../../utils/utils";
import { useProjectDrawer } from "../../utils/UseProjectDrawer";
import { taskService } from "../../service/taskService";
import { notificationService } from "../../service/notificationService";
import { DateField } from "../../shared-area/date-field/date-field";


interface TaskRowProps {
    task: TaskModel;
    hideProject?: boolean;
}


//One task: done tick, priority, text, owner / with whom, due date
export function TaskRow({ task, hideProject }: TaskRowProps) {

    const me = useSelector((state: RootState) => state.auth.user);
    const users = useSelector((state: RootState) => state.data.users);
    const projects = useSelector((state: RootState) => state.data.projects);

    const { openProject } = useProjectDrawer();

    const project = projects.find(p => p.idProject === task.idProject);
    const bucket = dueBucket(task.dueDate);
    const privileged = isPrivileged(me?.role);
    const uid = Number(me?.idUser);
    //Manager/admin edit any task; employee only own/created (matches BE assertTaskEdit)
    const canEdit = privileged || Number(task.idOwner) === uid || Number(task.idCreatedBy) === uid;
    const canDelete = privileged || Number(task.idCreatedBy) === uid;

    const [editing, setEditing] = useState(false);
    const [draftText, setDraftText] = useState(task.taskText);
    const [draftWith, setDraftWith] = useState(task.withClient ? "client" : task.idWithUser ? String(task.idWithUser) : "");
    const [busy, setBusy] = useState(false);

    //No field edits without canEdit; privileged may still tweak done tasks.
    const fieldsLocked = !canEdit || (task.isDone && !privileged);


    async function update(change: Partial<TaskDto>) {
        try {
            await taskService.updateTask(task.idTask, change);
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function toggleDone() {
        try {
            await taskService.setDone(task.idTask, !task.isDone);
            if (!task.isDone) notificationService.success("המשימה סומנה כבוצעה");
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function remove() {
        if (!window.confirm("למחוק את המשימה?")) return;
        try {
            await taskService.deleteTask(task.idTask);
        } catch (err) {
            notificationService.error(err);
        }
    }

    function startEdit() {
        setDraftText(task.taskText);
        setDraftWith(task.withClient ? "client" : task.idWithUser ? String(task.idWithUser) : "");
        setEditing(true);
    }

    function cancelEdit() {
        setEditing(false);
        setDraftText(task.taskText);
        setDraftWith(task.withClient ? "client" : task.idWithUser ? String(task.idWithUser) : "");
    }

    async function saveEdit() {
        const text = draftText.trim();
        if (!text) {
            notificationService.error("צריך לכתוב את המשימה");
            return;
        }
        setBusy(true);
        try {
            await taskService.updateTask(task.idTask, {
                taskText: text,
                withClient: draftWith === "client",
                idWithUser: draftWith && draftWith !== "client" ? Number(draftWith) : null
            });
            setEditing(false);
            notificationService.success("המשימה עודכנה");
        } catch (err) {
            notificationService.error(err);
        } finally {
            setBusy(false);
        }
    }


    return (
        <div className={`trow prio-${task.priority}${task.isDone ? " done" : ""}${editing ? " editing" : ""}`}>

            <Tooltip title={task.isDone ? "החזרה לפתוחות" : "סימון כבוצע"}>
                <IconButton size="small" className="trow-tick" onClick={toggleDone}>
                    {task.isDone ? <UndoIcon fontSize="small" /> : <CheckIcon fontSize="small" />}
                </IconButton>
            </Tooltip>

            <Select size="small" value={task.priority} disabled={fieldsLocked} className={`trow-prio tag-${task.priority}`}
                onChange={e => update({ priority: e.target.value as Priority })}>
                {Object.values(Priority).map(p => <MenuItem key={p} value={p}>{priorityLabel[p]}</MenuItem>)}
            </Select>

            <div className="trow-main">
                {editing ? (
                    <div className="trow-edit">
                        <TextField
                            size="small"
                            label="תוכן המשימה"
                            value={draftText}
                            onChange={e => setDraftText(e.target.value)}
                            className="trow-edit-text"
                            autoFocus
                            onKeyDown={e => {
                                if (e.key === "Enter") { e.preventDefault(); saveEdit(); }
                                if (e.key === "Escape") cancelEdit();
                            }}
                        />
                        <TextField select size="small" label="מול מי" value={draftWith} onChange={e => setDraftWith(e.target.value)} className="trow-edit-with">
                            <MenuItem value="">—</MenuItem>
                            <MenuItem value="client">לקוח</MenuItem>
                            {users.filter(u => u.isActive || u.idUser === task.idWithUser).map(u => (
                                <MenuItem key={u.idUser} value={String(u.idUser)}>{u.firstName}</MenuItem>
                            ))}
                        </TextField>
                        <div className="trow-edit-actions">
                            <button type="button" className="link" onClick={cancelEdit} disabled={busy}>ביטול</button>
                            <button type="button" className="link" onClick={saveEdit} disabled={busy}>שמירה</button>
                        </div>
                    </div>
                ) : (
                    <>
                        <span className="trow-text">{task.taskText}</span>
                        <div className="trow-meta">
                            {!hideProject && (task.idProject ? (
                                <button type="button" className="link" onClick={() => openProject(task.idProject!)}>
                                    {task.clientName}{task.projectName ? ` · ${task.projectName}` : ""}
                                </button>
                            ) : <span className="trow-general">נושא כללי</span>)}
                            {task.withClient && <span>מול: לקוח</span>}
                            {task.withName && <span>מול: {task.withName}</span>}
                            {task.isDone && task.doneAt && <span>בוצע {fmtDate(task.doneAt)}</span>}
                        </div>
                    </>
                )}
            </div>

            <Select size="small" displayEmpty value={task.externalOwner ?? task.idOwner ?? ""} disabled={fieldsLocked} className="trow-owner"
                onChange={e => {
                    const value = String(e.target.value);
                    update(externalOwnerLabel[value] ? { idOwner: null, externalOwner: value } : { idOwner: value === "" ? null : Number(value), externalOwner: null });
                }}>
                <MenuItem value="">ללא אחראי/ת</MenuItem>
                {users.filter(u => u.isActive || u.idUser === task.idOwner)
                    .filter(u => !project || project.members.some(m => m.idUser === u.idUser) || u.idUser === task.idOwner || isPrivileged(u.role))
                    .map(u => <MenuItem key={u.idUser} value={u.idUser}>{u.firstName}</MenuItem>)}
                {Object.entries(externalOwnerLabel).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </Select>

            <DateField compact late={bucket === "באיחור" && !task.isDone} value={task.dueDate} disabled={fieldsLocked}
                onChange={v => update({ dueDate: v })} className="trow-due" />

            <div className="trow-actions">
                {canEdit && !editing && (
                    <Tooltip title="עריכה">
                        <IconButton size="small" onClick={startEdit} aria-label="עריכה">
                            <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                    </Tooltip>
                )}
                {canDelete ? (
                    <Tooltip title="מחיקה"><IconButton size="small" onClick={remove}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
                ) : <span />}
            </div>

        </div>
    );
}
