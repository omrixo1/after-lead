-- Activate After Lead AI assistant platform-wide (intents work without a provider key).
UPDATE "AiPlatformSettings"
SET
  "enabled" = true,
  "featureAssistant" = true
WHERE id = 'default';

INSERT INTO "AiPlatformSettings" ("id", "enabled", "featureAssistant", "updatedAt")
SELECT 'default', true, true, NOW()
WHERE NOT EXISTS (SELECT 1 FROM "AiPlatformSettings" WHERE id = 'default');
