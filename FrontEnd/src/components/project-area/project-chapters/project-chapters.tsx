import "./project-chapters.css";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSelector } from "react-redux";
import { Button, IconButton, MenuItem, TextField, Tooltip } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import type { RootState } from "../../redux/store";
import type { ChapterModel, ChapterStageDto, ChapterStageModel, ProjectDetailsModel } from "../../models/project-model";
import { ChapterStageStatus, chapterStageLabel, chapterStageStatusLabel } from "../../models/enum";
import { fmtDate, isPrivileged, todayISO } from "../../utils/utils";
import { projectService } from "../../service/projectService";
import { notificationService } from "../../service/notificationService";
import { DateField } from "../../shared-area/date-field/date-field";



function isoTime(iso?: string | null): number | null {
    if (!iso) return null;
    const time = Date.parse(iso.slice(0, 10) + "T00:00:00");
    return Number.isNaN(time) ? null : time;
}

function stageTitle(stage: ChapterStageModel): string {
    return stage.stageName?.trim() || chapterStageLabel[stage.stageKey];
}


//Chapters, per-stage deadlines, assignee, and a project Gantt. Empty when the project has no chapters.
export function ProjectChapters({ project }: { project: ProjectDetailsModel }) {

    const me = useSelector((state: RootState) => state.auth.user);
    const users = useSelector((state: RootState) => state.data.users);
    const canManage = isPrivileged(me?.role);

    const chapters = project.chapters ?? [];
    const [newName, setNewName] = useState("");

    const memberIds = project.members.map(m => m.idUser);
    const assignees = [...users.filter(u => memberIds.includes(u.idUser)), ...users.filter(u => u.isActive && !memberIds.includes(u.idUser))];


    async function addChapter() {
        try {
            await projectService.addChapter(project.idProject, { chapterName: newName });
            notificationService.success("הפרק נוסף");
            setNewName("");
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function updateChapter(chapter: ChapterModel, change: { chapterName?: string }) {
        try {
            await projectService.updateChapter(chapter.idChapter, change);
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function removeChapter(chapter: ChapterModel) {
        if (!window.confirm(`למחוק את הפרק "${chapter.chapterName}"?`)) return;
        try {
            await projectService.deleteChapter(chapter.idChapter);
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function updateStage(stage: ChapterStageModel, change: ChapterStageDto) {
        try {
            await projectService.updateChapterStage(stage.idChapterStage, change);
        } catch (err) {
            notificationService.error(err);
        }
    }

    async function updateEndDate(endDate: string | null) {
        try {
            await projectService.updateProjectEndDate(project.idProject, endDate);
        } catch (err) {
            notificationService.error(err);
        }
    }


    return (
        <div className="pchapters" dir="rtl">

            <div className="card pchapters-deadline">
                <div>
                    <strong>דדליין סופי של הפרויקט</strong>
                    <p className="note">מופיע בגאנט כקו סיום. פרויקט בלי פרקים ממשיך לעבוד כמו היום.</p>
                </div>
                <DateField
                    label="תאריך סיום"
                    value={project.endDate}
                    onChange={updateEndDate}
                    disabled={!canManage}
                    late={!!project.endDate && project.endDate < todayISO()}
                />
            </div>

            <ProjectGantt project={project} chapters={chapters} />

            {chapters.map(chapter => (
                <section key={chapter.idChapter} className="card pchapter">
                    <div className="pchapter-head">
                        <TextField
                            label="שם הפרק"
                            defaultValue={chapter.chapterName}
                            disabled={!canManage}
                            onBlur={e => {
                                const name = e.target.value.trim();
                                if (name && name !== chapter.chapterName) updateChapter(chapter, { chapterName: name });
                            }}
                        />
                        {canManage && (
                            <Tooltip title="מחיקת פרק">
                                <IconButton onClick={() => removeChapter(chapter)} aria-label="מחיקת פרק">
                                    <DeleteOutlineIcon />
                                </IconButton>
                            </Tooltip>
                        )}
                    </div>

                    <div className="pchapter-stages">
                        {chapter.stages.map(stage => (
                            <div key={stage.idChapterStage} className={`pchapter-stage st-${stage.status}`}>
                                {canManage ? (
                                    <TextField
                                        label="שם השלב"
                                        defaultValue={stageTitle(stage)}
                                        onBlur={e => {
                                            const name = e.target.value.trim();
                                            if (name && name !== stageTitle(stage)) updateStage(stage, { stageName: name });
                                        }}
                                    />
                                ) : (
                                    <span className="pchapter-stage-name">{stageTitle(stage)}</span>
                                )}
                                <TextField
                                    select
                                    label="עובד/ת"
                                    value={stage.idAssignee ?? ""}
                                    disabled={!canManage}
                                    onChange={e => updateStage(stage, { idAssignee: e.target.value === "" ? null : Number(e.target.value) })}
                                >
                                    <MenuItem value="">—</MenuItem>
                                    {assignees.map(u => <MenuItem key={u.idUser} value={u.idUser}>{u.firstName}</MenuItem>)}
                                </TextField>
                                <TextField
                                    select
                                    value={stage.status}
                                    onChange={e => updateStage(stage, { status: e.target.value as ChapterStageStatus })}
                                >
                                    {Object.values(ChapterStageStatus).map(status => (
                                        <MenuItem key={status} value={status}>{chapterStageStatusLabel[status]}</MenuItem>
                                    ))}
                                </TextField>
                                <TextField
                                    key={stage.stageNote ?? ""}
                                    label="הערה"
                                    className="pchapter-note"
                                    defaultValue={stage.stageNote ?? ""}
                                    title={stage.stageNote ?? ""}
                                    autoComplete="off"
                                    slotProps={{ htmlInput: { maxLength: 500 } }}
                                    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                                    onBlur={e => {
                                        const note = e.target.value.trim();
                                        if (note !== (stage.stageNote ?? "")) updateStage(stage, { stageNote: note || null });
                                    }}
                                />
                                <DateField
                                    label="תחילת השלב"
                                    value={stage.dueDate}
                                    onChange={dueDate => updateStage(stage, { dueDate })}
                                    late={!!stage.dueDate && stage.status !== ChapterStageStatus.Done && stage.dueDate < todayISO()}
                                />
                                <DateField
                                    label="סיום השלב"
                                    value={stage.endDate}
                                    onChange={endDate => updateStage(stage, { endDate })}
                                    late={!!stage.endDate && stage.status !== ChapterStageStatus.Done && stage.endDate < todayISO()}
                                />
                            </div>
                        ))}
                    </div>
                </section>
            ))}

            {!chapters.length && (
                <div className="list">
                    <div className="empty">
                        <strong>אין פרקים בפרויקט הזה</strong>
                        הפרויקט ממשיך לעבוד עם שלבי העבודה הרגילים. אפשר להוסיף פרקים כשצריך לפצל את העבודה.
                    </div>
                </div>
            )}

            {canManage && (
                <div className="card pchapters-add">
                    <TextField
                        label="פרק חדש"
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        className="grow"
                    />
                    <Button variant="contained" startIcon={<AddIcon />} disabled={!newName.trim()} onClick={addChapter}>
                        הוספת פרק
                    </Button>
                </div>
            )}

        </div>
    );
}


function stageStart(stage: ChapterStageModel): number | null {
    return isoTime(stage.dueDate) ?? isoTime(stage.endDate);
}

function stageEnd(stage: ChapterStageModel): number | null {
    return isoTime(stage.endDate) ?? isoTime(stage.dueDate);
}

function chapterDates(chapter: ChapterModel): number[] {
    return chapter.stages.flatMap(stage => [isoTime(stage.dueDate), isoTime(stage.endDate)]).filter((value): value is number => value !== null);
}

function chapterTicks(chapter: ChapterModel) {
    const seen = new Set<number>();
    const items: { time: number, label: string }[] = [];

    for (const time of chapterDates(chapter)) {
        if (seen.has(time)) continue;
        seen.add(time);
        const date = new Date(time);
        items.push({
            time,
            label: `${date.getDate()}.${date.getMonth() + 1}`
        });
    }

    return items.sort((a, b) => a.time - b.time);
}

function stageRangeLabel(stage: ChapterStageModel): string {
    if (stage.dueDate && stage.endDate) return `${fmtDate(stage.dueDate)} – ${fmtDate(stage.endDate)}`;
    if (stage.dueDate) return fmtDate(stage.dueDate);
    if (stage.endDate) return fmtDate(stage.endDate);
    return "בלי תאריך";
}

//Column width follows the 27.12 label, so every date column stays that narrow.
function DateColumnProbe({ onWidth }: { onWidth: (width: number) => void }) {
    const ref = useRef<HTMLSpanElement>(null);

    useLayoutEffect(() => {
        const width = ref.current?.getBoundingClientRect().width;
        if (width) onWidth(Math.ceil(width) + 10);
    }, [onWidth]);

    return <span ref={ref} className="gantt-tick gantt-col-probe" aria-hidden="true">27.12</span>;
}

//Visible horizontal scrollbar under the chart. The thumb starts on the right in RTL.
function GanttScroll({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const [bar, setBar] = useState({ thumb: 100, offset: 0, needed: false });

    const sync = () => {
        const el = ref.current;
        if (!el) return;
        const max = Math.max(0, el.scrollWidth - el.clientWidth);
        const thumb = max === 0 ? 100 : Math.max(12, (el.clientWidth / el.scrollWidth) * 100);
        const progress = max === 0 ? 0 : Math.min(1, Math.abs(el.scrollLeft) / max);
        setBar({ thumb, offset: progress * (100 - thumb), needed: true });
    };

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.scrollLeft = 0;
        sync();
        const observer = new ResizeObserver(sync);
        observer.observe(el);
        if (el.firstElementChild) observer.observe(el.firstElementChild);
        return () => observer.disconnect();
    }, []);

    const scrollToRatio = (ratio: number) => {
        const el = ref.current;
        if (!el) return;
        const max = Math.max(0, el.scrollWidth - el.clientWidth);
        const rtl = getComputedStyle(el).direction === "rtl";
        el.scrollLeft = (rtl ? -1 : 1) * ratio * max;
        sync();
    };

    return (
        <div className="gantt-scroll-wrap">
            <div ref={ref} className="gantt-scroll" dir="rtl" onScroll={sync}>
                {children}
            </div>
            {bar.needed && (
                <div
                    className="gantt-scrollbar"
                    dir="rtl"
                    onPointerDown={event => {
                        const track = event.currentTarget.getBoundingClientRect();
                        const x = track.right - event.clientX;
                        const ratio = Math.min(1, Math.max(0, x / track.width));
                        scrollToRatio(ratio);
                        const move = (next: PointerEvent) => {
                            const nx = track.right - next.clientX;
                            scrollToRatio(Math.min(1, Math.max(0, nx / track.width)));
                        };
                        const up = () => {
                            window.removeEventListener("pointermove", move);
                            window.removeEventListener("pointerup", up);
                        };
                        window.addEventListener("pointermove", move);
                        window.addEventListener("pointerup", up);
                    }}
                >
                    <i style={{ width: `${bar.thumb}%`, insetInlineStart: `${bar.offset}%` }} />
                </div>
            )}
        </div>
    );
}

function ProjectGantt({ project, chapters }: { project: ProjectDetailsModel, chapters: ChapterModel[] }) {

    const [tip, setTip] = useState<{ x: number, y: number, text: string } | null>(null);
    const [dateCol, setDateCol] = useState(0);
    const hasDates = chapters.some(chapter => chapterDates(chapter).length > 0);

    return (
        <section className="card pchapters-gantt">
            <div className="pchapters-gantt-head">
                <strong>גאנט הפרויקט</strong>
                {project.endDate && <span className="note">סיום מתוכנן: {fmtDate(project.endDate)}</span>}
            </div>

            {!hasDates && (
                <div className="empty">
                    <strong>עדיין אין תאריכים לגאנט</strong>
                    קובעים דדליין לכל שלב בפרק, ודדליין סופי לפרויקט.
                </div>
            )}

            <DateColumnProbe onWidth={setDateCol} />

            {hasDates && (
                <div className="gantt">
                    {chapters.map(chapter => {
                        const ticks = chapterTicks(chapter);
                        const chartWidth = dateCol > 0 ? ticks.length * dateCol : undefined;
                        const colsStyle = chartWidth ? { width: chartWidth } : undefined;

                        return (
                            <div key={chapter.idChapter} className="gantt-block">
                                <div className="gantt-chapter-title">
                                    <b>{chapter.chapterName}</b>
                                </div>

                                <GanttScroll>
                                    <div className="gantt-board" style={chartWidth ? { width: `calc(1.5cm + 28px + ${chartWidth}px)` } : undefined}>
                                        {ticks.length > 0 && (
                                            <div className="gantt-axis">
                                                <div className="gantt-meta gantt-meta-head">שלב</div>
                                                <div className="gantt-scale gantt-cols" dir="rtl" style={colsStyle}>
                                                    {ticks.map(tick => (
                                                        <span
                                                            key={`${tick.time}-${tick.label}`}
                                                            className="gantt-tick gantt-date-col"
                                                            style={dateCol ? { width: dateCol } : undefined}
                                                        >
                                                            {tick.label}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {chapter.stages.map(stage => {
                                            const start = stageStart(stage);
                                            const end = stageEnd(stage);
                                            const startIndex = start === null ? -1 : ticks.findIndex(tick => tick.time === start);
                                            const endIndex = end === null ? -1 : ticks.findIndex(tick => tick.time === end);
                                            const from = startIndex < 0 || endIndex < 0 ? -1 : Math.min(startIndex, endIndex);
                                            const to = startIndex < 0 || endIndex < 0 ? -1 : Math.max(startIndex, endIndex);
                                            const tipText = `${stageTitle(stage)} · ${stageRangeLabel(stage)}${stage.stageNote ? ` · ${stage.stageNote}` : ""}`;

                                            return (
                                                <div key={stage.idChapterStage} className="gantt-row">
                                                    <div className="gantt-meta" title={stageTitle(stage)}>
                                                        <b>{stageTitle(stage)}</b>
                                                        <span>{stageRangeLabel(stage)}</span>
                                                    </div>
                                                    <div className="gantt-track gantt-cols" dir="rtl" style={colsStyle}>
                                                        {ticks.map(tick => (
                                                            <span
                                                                key={`${tick.time}-${tick.label}`}
                                                                className="gantt-date-col"
                                                                style={dateCol ? { width: dateCol } : undefined}
                                                            />
                                                        ))}
                                                        {from >= 0 && ticks.length > 0 && (
                                                            <span
                                                                className={`gantt-bar st-${stage.status}`}
                                                                style={{
                                                                    insetInlineStart: `${(from / ticks.length) * 100}%`,
                                                                    width: `${((to - from + 1) / ticks.length) * 100}%`
                                                                }}
                                                                onMouseEnter={event => setTip({ x: event.clientX, y: event.clientY, text: tipText })}
                                                                onMouseMove={event => setTip({ x: event.clientX, y: event.clientY, text: tipText })}
                                                                onMouseLeave={() => setTip(null)}
                                                            />
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </GanttScroll>
                            </div>
                        );
                    })}
                </div>
            )}

            {tip && (
                <div className="gantt-tooltip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.text}</div>
            )}
        </section>
    );
}
