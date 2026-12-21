-- Additive: optional worker for each chapter stage.
-- Existing stage rows keep their dates. Stages with no worker yet receive the chapter assignee, if one was set.
-- Do not run 01-init.sql on a database that already has data.

USE project_manager;
SET NAMES utf8mb4;

SET @has_assignee := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'chapter_stages'
      AND COLUMN_NAME = 'id_assignee'
);

SET @sql := IF(
    @has_assignee = 0,
    'ALTER TABLE chapter_stages ADD COLUMN id_assignee INT UNSIGNED NULL AFTER status, ADD CONSTRAINT fk_chapter_stages_assignee FOREIGN KEY (id_assignee) REFERENCES users(id_user) ON DELETE SET NULL',
    'SELECT 1'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE chapter_stages s
JOIN project_chapters c ON c.id_chapter = s.id_chapter
SET s.id_assignee = c.id_assignee
WHERE s.id_assignee IS NULL
  AND c.id_assignee IS NOT NULL;
