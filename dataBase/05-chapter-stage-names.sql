-- Additive: optional custom name for each chapter stage.
-- Existing rows stay unchanged; the UI falls back to the default Hebrew label.
-- Do not run 01-init.sql on a database that already has data.

USE project_manager;
SET NAMES utf8mb4;

SET @has_stage_name := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'chapter_stages'
      AND COLUMN_NAME = 'stage_name'
);

SET @sql := IF(
    @has_stage_name = 0,
    'ALTER TABLE chapter_stages ADD COLUMN stage_name VARCHAR(200) NULL AFTER stage_key',
    'SELECT 1'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
