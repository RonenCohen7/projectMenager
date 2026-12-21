-- Additive: optional end date for each chapter stage.
-- The existing due_date stays the stage start. Existing rows stay unchanged.
-- Do not run 01-init.sql on a database that already has data.

USE project_manager;
SET NAMES utf8mb4;

SET @has_end_date := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'chapter_stages'
      AND COLUMN_NAME = 'end_date'
);

SET @sql := IF(
    @has_end_date = 0,
    'ALTER TABLE chapter_stages ADD COLUMN end_date DATE NULL AFTER due_date',
    'SELECT 1'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
