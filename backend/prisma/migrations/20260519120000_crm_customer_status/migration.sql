-- CRM customer blacklist + normalized phone lookup stability
CREATE TYPE "CrmCustomerStatus" AS ENUM ('ACTIVE', 'BLACKLISTED');

ALTER TABLE "CrmCustomer" ADD COLUMN "status" "CrmCustomerStatus" NOT NULL DEFAULT 'ACTIVE';
