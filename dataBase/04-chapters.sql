-- Additive local migration: project chapters, chapter stages, and stage deadlines.
-- Safe on an existing database. Does not drop or rewrite current tables or rows.
-- Do not run 01-init.sql on a database that already has data.

USE project_manager;
SET NAMES utf8mb4;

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
);

CREATE TABLE IF NOT EXISTS chapter_stages (
    id_chapter_stage INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_chapter INT UNSIGNED NOT NULL,
    stage_key ENUM(
        'development',
        'production',
        'first_delivery',
        'fixes_round_1',
        'fixes_round_2',
        'completed'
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
);
