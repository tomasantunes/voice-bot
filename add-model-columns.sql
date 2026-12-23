-- Run once on databases created before model selection was added.
USE voice_bot;

ALTER TABLE user_settings
  ADD COLUMN model VARCHAR(64) NOT NULL DEFAULT 'gpt-6.3-astra' AFTER mode;

-- NULL marks meetings recorded before model selection existed.
ALTER TABLE meetings
  ADD COLUMN model VARCHAR(64) NULL AFTER mode;
