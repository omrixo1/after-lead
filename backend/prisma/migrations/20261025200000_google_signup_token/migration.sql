-- CreateTable
CREATE TABLE "GoogleSignupToken" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "googleId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoogleSignupToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GoogleSignupToken_jti_key" ON "GoogleSignupToken"("jti");

-- CreateIndex
CREATE INDEX "GoogleSignupToken_email_idx" ON "GoogleSignupToken"("email");

-- CreateIndex
CREATE INDEX "GoogleSignupToken_expiresAt_idx" ON "GoogleSignupToken"("expiresAt");
