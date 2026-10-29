-- Autoriser uniquement les nullifications FK (tenant / actor) pour cleanup / onDelete SetNull
CREATE OR REPLACE FUNCTION audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'AuditLog is append-only: DELETE not allowed';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    -- Champs immuables du journal
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.action IS DISTINCT FROM OLD.action
       OR NEW."occurredAt" IS DISTINCT FROM OLD."occurredAt"
       OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
       OR NEW."rowHash" IS DISTINCT FROM OLD."rowHash"
       OR NEW."prevHash" IS DISTINCT FROM OLD."prevHash"
       OR NEW."entityId" IS DISTINCT FROM OLD."entityId"
       OR NEW."entityType" IS DISTINCT FROM OLD."entityType"
       OR NEW."correlationId" IS DISTINCT FROM OLD."correlationId"
       OR NEW.result IS DISTINCT FROM OLD.result
       OR NEW."summaryKey" IS DISTINCT FROM OLD."summaryKey"
       OR NEW.changes IS DISTINCT FROM OLD.changes
       OR NEW.metadata IS DISTINCT FROM OLD.metadata
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW."actorType" IS DISTINCT FROM OLD."actorType"
       OR NEW."actorName" IS DISTINCT FROM OLD."actorName"
       OR NEW."actorRole" IS DISTINCT FROM OLD."actorRole"
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.source IS DISTINCT FROM OLD.source
       OR NEW."requestId" IS DISTINCT FROM OLD."requestId"
       OR NEW."entityRef" IS DISTINCT FROM OLD."entityRef"
       OR NEW.ip IS DISTINCT FROM OLD.ip
       OR NEW."userAgent" IS DISTINCT FROM OLD."userAgent"
       OR NEW.method IS DISTINCT FROM OLD.method
       OR NEW.path IS DISTINCT FROM OLD.path
       OR NEW."userId" IS DISTINCT FROM OLD."userId" AND NEW."userId" IS NOT NULL
       OR NEW."userEmail" IS DISTINCT FROM OLD."userEmail"
       OR NEW."targetType" IS DISTINCT FROM OLD."targetType"
       OR NEW."targetId" IS DISTINCT FROM OLD."targetId"
       -- tenantId / actorUserId : seulement → NULL autorisé
       OR (NEW."tenantId" IS DISTINCT FROM OLD."tenantId" AND NEW."tenantId" IS NOT NULL)
       OR (NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId" AND NEW."actorUserId" IS NOT NULL)
    THEN
      RAISE EXCEPTION 'AuditLog is append-only: UPDATE not allowed';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
