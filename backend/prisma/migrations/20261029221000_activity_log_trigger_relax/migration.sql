-- Assouplir UPDATE (tenantId → NULL) + helper purge tests/rétention ops
CREATE OR REPLACE FUNCTION audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'AuditLog is append-only: DELETE not allowed';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.action IS DISTINCT FROM OLD.action
       OR NEW."occurredAt" IS DISTINCT FROM OLD."occurredAt"
       OR NEW."rowHash" IS DISTINCT FROM OLD."rowHash"
       OR NEW."prevHash" IS DISTINCT FROM OLD."prevHash"
       OR NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId"
       OR NEW."entityId" IS DISTINCT FROM OLD."entityId"
       OR (NEW."tenantId" IS DISTINCT FROM OLD."tenantId" AND NEW."tenantId" IS NOT NULL)
    THEN
      RAISE EXCEPTION 'AuditLog is append-only: UPDATE not allowed';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION audit_log_force_delete_tenant(p_tenant text)
RETURNS integer AS $$
DECLARE n integer;
BEGIN
  ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_delete;
  ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_update;
  DELETE FROM "AuditLog" WHERE "tenantId" = p_tenant;
  GET DIAGNOSTICS n = ROW_COUNT;
  ALTER TABLE "AuditLog" ENABLE TRIGGER audit_log_no_update;
  ALTER TABLE "AuditLog" ENABLE TRIGGER audit_log_no_delete;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
