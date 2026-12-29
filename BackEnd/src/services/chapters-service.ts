import { OkPacketParams } from "mysql2";
import { PoolConnection } from "mysql2/promise";
import { dal } from "../utils/dal";
import { ChapterDto, ChapterModel, ChapterStageDto, ChapterStageModel } from "../models/project-model";
import { TokenUser } from "../models/user-model";
import { ForbiddenError, ResourceNotFoundError, ValidationError } from "../models/client-errors";
import { addColumnIfMissing, addEnumValueIfMissing } from "../utils/schema";
import { cleanOrNull, dateOrNull, enumOrDefault, numberOrNull, sanitizeText } from "../utils/sanitize";
import { CHAPTER_STAGE_KEYS, CHAPTER_STAGE_LABELS, ChapterStageKey, ChapterStageStatus, MemberRole } from "../enum/enum";
import { isPrivileged } from "../middleware/role-middleware";
import { projectService } from "./projects-service";


//Pipeline order is fixed by stage key, so a stage added later sits in place without renumbering old rows
const STAGE_ORDER = `ORDER BY FIELD(s.stage_key, ${CHAPTER_STAGE_KEYS.map(key => `'${key}'`).join(", ")}), s.id_chapter_stage`;


class ChapterService {

    private readonly chapterSql = `
        SELECT
            c.id_chapter AS idChapter,
            c.id_project AS idProject,
            c.chapter_name AS chapterName,
            c.sort_order AS sortOrder,
            c.id_assignee AS idAssignee,
            u.first_name AS assigneeName
        FROM project_chapters c

        LEFT JOIN users u
            ON u.id_user = c.id_assignee
    `;

    private readonly stageSql = `
        SELECT
            s.id_chapter_stage AS idChapterStage,
            s.id_chapter AS idChapter,
            s.stage_key AS stageKey,
            s.stage_name AS stageName,
            s.sort_order AS sortOrder,
            s.status,
            s.stage_note AS stageNote,
            s.id_assignee AS idAssignee,
            u.first_name AS assigneeName,
            s.due_date AS dueDate,
            s.end_date AS endDate
        FROM chapter_stages s

        LEFT JOIN users u
            ON u.id_user = s.id_assignee
    `;


    //Create the new tables on an existing database. Never drops or rewrites current rows.
    public async ensureSchema(): Promise<void> {
        await dal.execute(`
            CREATE TABLE IF NOT EXISTS project_chapters (
                id_chapter INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                id_project INT UNSIGNED NOT NULL,
                chapter_name VARCHAR(200) NOT NULL,
                sort_order INT NOT NULL DEFAULT 0,
                id_assignee INT UNSIGNED NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_chapters_project (id_project, sort_order),
                CONSTRAINT fk_chapters_project FOREIGN KEY (id_project) REFERENCES projects(id_project) ON DELETE CASCADE,
                CONSTRAINT fk_chapters_assignee FOREIGN KEY (id_assignee) REFERENCES users(id_user) ON DELETE SET NULL
            )
        `);

        await dal.execute(`
            CREATE TABLE IF NOT EXISTS chapter_stages (
                id_chapter_stage INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                id_chapter INT UNSIGNED NOT NULL,
                stage_key ENUM(
                    'development',
                    'production',
                    'first_delivery',
                    'fixes_round_1',
                    'fixes_round_2',
                    'completed',
                    'second_delivery'
                ) NOT NULL,
                stage_name VARCHAR(200) NULL,
                sort_order INT NOT NULL DEFAULT 0,
                status ENUM('todo', 'doing', 'done') NOT NULL DEFAULT 'todo',
                id_assignee INT UNSIGNED NULL,
                due_date DATE NULL,
                end_date DATE NULL,
                UNIQUE KEY uq_chapter_stage (id_chapter, stage_key),
                INDEX idx_chapter_stages_chapter (id_chapter, sort_order),
                CONSTRAINT fk_chapter_stages_chapter FOREIGN KEY (id_chapter) REFERENCES project_chapters(id_chapter) ON DELETE CASCADE,
                CONSTRAINT fk_chapter_stages_assignee FOREIGN KEY (id_assignee) REFERENCES users(id_user) ON DELETE SET NULL
            )
        `);

        const columns = await dal.execute(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_stages' AND COLUMN_NAME = 'stage_name'`
        ) as any[];

        if (!columns[0]) {
            await dal.execute(`ALTER TABLE chapter_stages ADD COLUMN stage_name VARCHAR(200) NULL AFTER stage_key`);
        }

        const endColumns = await dal.execute(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_stages' AND COLUMN_NAME = 'end_date'`
        ) as any[];

        if (!endColumns[0]) {
            await dal.execute(`ALTER TABLE chapter_stages ADD COLUMN end_date DATE NULL AFTER due_date`);
        }

        const assigneeColumns = await dal.execute(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_stages' AND COLUMN_NAME = 'id_assignee'`
        ) as any[];

        if (!assigneeColumns[0]) {
            await dal.execute(`ALTER TABLE chapter_stages ADD COLUMN id_assignee INT UNSIGNED NULL AFTER status`);
            await dal.execute(`ALTER TABLE chapter_stages ADD CONSTRAINT fk_chapter_stages_assignee FOREIGN KEY (id_assignee) REFERENCES users(id_user) ON DELETE SET NULL`);
            await dal.execute(`
                UPDATE chapter_stages s
                JOIN project_chapters c ON c.id_chapter = s.id_chapter
                SET s.id_assignee = c.id_assignee
                WHERE s.id_assignee IS NULL AND c.id_assignee IS NOT NULL
            `);
        }

        await addColumnIfMissing("chapter_stages", "stage_note", "VARCHAR(500) NULL AFTER status");
        await addEnumValueIfMissing("chapter_stages", "stage_key", ChapterStageKey.SecondDelivery, false);

        //Existing chapters get the new stage once; their current stages stay as they are
        await dal.execute(`
            INSERT INTO chapter_stages (id_chapter, stage_key, stage_name, sort_order, status)
            SELECT c.id_chapter, ?, ?, ?, ?
            FROM project_chapters c
            WHERE NOT EXISTS (SELECT 1 FROM chapter_stages s WHERE s.id_chapter = c.id_chapter AND s.stage_key = ?)
        `, [ChapterStageKey.SecondDelivery, CHAPTER_STAGE_LABELS[ChapterStageKey.SecondDelivery],
            CHAPTER_STAGE_KEYS.indexOf(ChapterStageKey.SecondDelivery), ChapterStageStatus.Todo, ChapterStageKey.SecondDelivery]);
    }


    public async getProjectChapters(idProject: number): Promise<ChapterModel[]> {
        const chapters = await dal.execute(
            `${this.chapterSql} WHERE c.id_project = ? ORDER BY c.sort_order, c.id_chapter`,
            [idProject]
        ) as ChapterModel[];

        if (!chapters.length) return [];

        const stages = await dal.execute(
            `${this.stageSql}
             WHERE s.id_chapter IN (${chapters.map(() => "?").join(",")})
             ${STAGE_ORDER}`,
            chapters.map(chapter => chapter.idChapter)
        ) as ChapterStageModel[];

        for (const chapter of chapters) {
            chapter.stages = stages.filter(stage => stage.idChapter === chapter.idChapter);
        }

        return chapters;
    }


    public async addChapter(idProject: number, chapter: ChapterDto, user: TokenUser): Promise<ChapterModel[]> {
        await this.assertManage(user, idProject);

        const chapterName = sanitizeText(chapter.chapterName);
        if (!chapterName) throw new ValidationError("יש למלא שם פרק");

        const idAssignee = await this.cleanAssignee(chapter.idAssignee);

        const rows = await dal.execute(
            `SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM project_chapters WHERE id_project = ?`,
            [idProject]
        ) as { maxOrder: number }[];

        await dal.transaction(async connection => {
            const [info] = await connection.query(
                `INSERT INTO project_chapters (id_project, chapter_name, sort_order, id_assignee) VALUES (?, ?, ?, ?)`,
                [idProject, chapterName, Number(rows[0].maxOrder) + 1, idAssignee]
            ) as [OkPacketParams, any];

            await this.insertDefaultStages(connection, info.insertId!);

            if (idAssignee) {
                await this.ensureProjectMember(connection, idProject, idAssignee);
            }
        });

        await projectService.touch(idProject);
        return await this.getProjectChapters(idProject);
    }


    public async updateChapter(id: number, chapter: ChapterDto, user: TokenUser): Promise<ChapterModel> {
        const current = await this.getOneChapter(id);
        await projectService.assertAccess(user, current.idProject);

        const merged = { ...current, ...chapter };
        const chapterName = sanitizeText(merged.chapterName);
        if (!chapterName) throw new ValidationError("יש למלא שם פרק");

        const assignmentChanged = chapter.idAssignee !== undefined;
        if (assignmentChanged || chapter.chapterName !== undefined || chapter.sortOrder !== undefined) {
            this.assertPrivileged(user);
        }

        const idAssignee = assignmentChanged ? await this.cleanAssignee(chapter.idAssignee) : current.idAssignee;

        await dal.transaction(async connection => {
            await connection.query(
                `UPDATE project_chapters SET chapter_name = ?, sort_order = ?, id_assignee = ? WHERE id_chapter = ?`,
                [chapterName, numberOrNull(merged.sortOrder) ?? current.sortOrder, idAssignee, id]
            );

            if (idAssignee) {
                await this.ensureProjectMember(connection, current.idProject, idAssignee);
            }
        });

        await projectService.touch(current.idProject);
        return await this.getOneChapter(id);
    }


    public async deleteChapter(id: number, user: TokenUser): Promise<void> {
        const current = await this.getOneChapter(id);
        await this.assertManage(user, current.idProject);

        await dal.execute(`DELETE FROM project_chapters WHERE id_chapter = ?`, [id]);
        await projectService.touch(current.idProject);
    }


    public async updateChapterStage(id: number, stage: ChapterStageDto, user: TokenUser): Promise<ChapterStageModel> {
        const current = await this.getOneStage(id);
        const chapter = await this.getOneChapter(current.idChapter);
        await projectService.assertAccess(user, chapter.idProject);

        const status = stage.status !== undefined
            ? enumOrDefault(stage.status, Object.values(ChapterStageStatus), current.status)
            : current.status;
        const dueDate = stage.dueDate !== undefined ? dateOrNull(stage.dueDate) : current.dueDate;
        const endDate = stage.endDate !== undefined ? dateOrNull(stage.endDate) : current.endDate;
        if (dueDate && endDate && endDate < dueDate) throw new ValidationError("תאריך הסיום חייב להיות אחרי תאריך ההתחלה");

        const stageNote = stage.stageNote !== undefined ? cleanOrNull(stage.stageNote) : current.stageNote;
        if (stageNote && stageNote.length > 500) throw new ValidationError("ההערה ארוכה מדי (עד 500 תווים)");

        let stageName = current.stageName;
        if (stage.stageName !== undefined) {
            this.assertPrivileged(user);
            stageName = sanitizeText(stage.stageName);
            if (!stageName) throw new ValidationError("יש למלא שם שלב");
        }

        let idAssignee = current.idAssignee;
        if (stage.idAssignee !== undefined) {
            this.assertPrivileged(user);
            idAssignee = await this.cleanAssignee(stage.idAssignee);
        }

        await dal.transaction(async connection => {
            await connection.query(
                `UPDATE chapter_stages SET stage_name = ?, status = ?, stage_note = ?, id_assignee = ?, due_date = ?, end_date = ? WHERE id_chapter_stage = ?`,
                [stageName, status, stageNote, idAssignee, dueDate, endDate, id]
            );

            if (idAssignee) {
                await this.ensureProjectMember(connection, chapter.idProject, idAssignee);
            }
        });

        await projectService.touch(chapter.idProject);
        return await this.getOneStage(id);
    }


    public async updateProjectEndDate(idProject: number, endDate: unknown, user: TokenUser): Promise<void> {
        await this.assertManage(user, idProject);
        await dal.execute(`UPDATE projects SET end_date = ? WHERE id_project = ?`, [dateOrNull(endDate), idProject]);
    }


    private async insertDefaultStages(connection: PoolConnection, idChapter: number): Promise<void> {
        for (const [index, stageKey] of CHAPTER_STAGE_KEYS.entries()) {
            await connection.query(
                `INSERT INTO chapter_stages (id_chapter, stage_key, stage_name, sort_order, status) VALUES (?, ?, ?, ?, ?)`,
                [idChapter, stageKey, CHAPTER_STAGE_LABELS[stageKey], index, ChapterStageStatus.Todo]
            );
        }
    }


    //Assignee must also see the project. Existing membership is left unchanged.
    private async ensureProjectMember(connection: PoolConnection, idProject: number, idUser: number): Promise<void> {
        const [rows] = await connection.query(
            `SELECT 1 FROM project_members WHERE id_project = ? AND id_user = ?`,
            [idProject, idUser]
        ) as [any[], any];

        if (rows[0]) return;

        await connection.query(
            `INSERT INTO project_members (id_project, id_user, member_role) VALUES (?, ?, ?)`,
            [idProject, idUser, MemberRole.Team]
        );
    }


    private async cleanAssignee(value: unknown): Promise<number | null> {
        const idUser = numberOrNull(value);
        if (!idUser) return null;

        const users = await dal.execute(`SELECT id_user FROM users WHERE id_user = ? AND is_active = TRUE`, [idUser]) as any[];
        if (!users[0]) throw new ValidationError("העובד/ת שנבחר/ה לא נמצא/ה");
        return idUser;
    }


    private async assertManage(user: TokenUser, idProject: number): Promise<void> {
        await projectService.assertAccess(user, idProject);
        this.assertPrivileged(user);
    }


    private assertPrivileged(user: TokenUser): void {
        if (!isPrivileged(user.role)) {
            throw new ForbiddenError("רק מנהל/ת או אדמין יכולים לנהל פרקים");
        }
    }


    private async getOneChapter(id: number): Promise<ChapterModel> {
        const chapters = await dal.execute(`${this.chapterSql} WHERE c.id_chapter = ?`, [id]) as ChapterModel[];
        if (!chapters[0]) throw new ResourceNotFoundError(id);
        chapters[0].stages = await dal.execute(
            `${this.stageSql} WHERE s.id_chapter = ? ${STAGE_ORDER}`,
            [id]
        ) as ChapterStageModel[];
        return chapters[0];
    }


    private async getOneStage(id: number): Promise<ChapterStageModel> {
        const stages = await dal.execute(`${this.stageSql} WHERE s.id_chapter_stage = ?`, [id]) as ChapterStageModel[];
        if (!stages[0]) throw new ResourceNotFoundError(id);
        return stages[0];
    }

}


export const chapterService = new ChapterService();
