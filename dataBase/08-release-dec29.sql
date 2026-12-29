-- Additive migration: "הטמעה" phase, external task owner, in-app notifications,
-- "מסירה שנייה" chapter stage and a free-text note per stage.
-- New enum values are appended at the end, so existing values keep their meaning.
-- Safe to run more than once. The backend applies the same changes on start.
-- Do not run 01-init.sql on a database that already has data.

USE project_manager;
SET NAMES utf8mb4;

ALTER TABLE projects MODIFY COLUMN phase ENUM('development', 'production', 'fixes', 'delivered', 'implementation') NULL;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND COLUMN_NAME = 'external_owner');
SET @sql := IF(@has_col = 0, 'ALTER TABLE tasks ADD COLUMN external_owner VARCHAR(30) NULL AFTER id_owner', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS notifications (
    id_notification INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_user INT UNSIGNED NOT NULL,
    id_task INT UNSIGNED NULL,
    id_actor INT UNSIGNED NULL,
    message VARCHAR(700) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_notifications_user (id_user, created_at),
    CONSTRAINT fk_notifications_user FOREIGN KEY (id_user) REFERENCES users(id_user) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_task FOREIGN KEY (id_task) REFERENCES tasks(id_task) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_actor FOREIGN KEY (id_actor) REFERENCES users(id_user) ON DELETE SET NULL
);

ALTER TABLE chapter_stages MODIFY COLUMN stage_key ENUM('development', 'production', 'first_delivery', 'fixes_round_1', 'fixes_round_2', 'completed', 'second_delivery') NOT NULL;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_stages' AND COLUMN_NAME = 'stage_note');
SET @sql := IF(@has_col = 0, 'ALTER TABLE chapter_stages ADD COLUMN stage_note VARCHAR(500) NULL AFTER status', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Stage order comes from the fixed pipeline in the backend; existing rows are not changed.
INSERT INTO chapter_stages (id_chapter, stage_key, stage_name, sort_order, status)
SELECT c.id_chapter, 'second_delivery', 'מסירה שנייה', 4, 'todo'
FROM project_chapters c
WHERE NOT EXISTS (SELECT 1 FROM chapter_stages s WHERE s.id_chapter = c.id_chapter AND s.stage_key = 'second_delivery');
