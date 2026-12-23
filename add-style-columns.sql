-- Run once on databases created before writing styles were added (after add-model-columns.sql).
USE voice_bot;

ALTER TABLE user_settings
  ADD COLUMN style JSON NULL AFTER model;

ALTER TABLE meetings
  ADD COLUMN style JSON NULL AFTER model;
