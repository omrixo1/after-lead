-- Employees can be created with a phone only: User.email becomes optional (the UNIQUE index stays; Postgres
-- allows several NULLs). Phone login uniqueness already exists (User_phone_key, 20261126200000_user_phone_login).
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;

-- Stop showing / storing made-up addresses: floor packers and phone-only employees created before this change.
UPDATE "User"
SET "email" = NULL
WHERE "email" ILIKE '%@packer.staff.afterlead.local'
   OR "email" ILIKE '%@employee.afterlead.local';
