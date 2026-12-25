CREATE TABLE "License" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenSuffix" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LicenseDevice" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL DEFAULT '',
    "boundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    CONSTRAINT "LicenseDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LicenseChallenge" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LicenseChallenge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LicenseLog" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT,
    "deviceId" TEXT,
    "event" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "ip" TEXT NOT NULL DEFAULT '',
    "userAgent" TEXT NOT NULL DEFAULT '',
    "message" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LicenseLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "License_tokenHash_key" ON "License"("tokenHash");
CREATE INDEX "License_status_expiresAt_idx" ON "License"("status", "expiresAt");
CREATE INDEX "License_createdAt_idx" ON "License"("createdAt");
CREATE UNIQUE INDEX "LicenseDevice_licenseId_key" ON "LicenseDevice"("licenseId");
CREATE INDEX "LicenseDevice_lastSeenAt_idx" ON "LicenseDevice"("lastSeenAt");
CREATE UNIQUE INDEX "LicenseChallenge_nonce_key" ON "LicenseChallenge"("nonce");
CREATE INDEX "LicenseChallenge_expiresAt_consumedAt_idx" ON "LicenseChallenge"("expiresAt", "consumedAt");
CREATE INDEX "LicenseLog_createdAt_idx" ON "LicenseLog"("createdAt");
CREATE INDEX "LicenseLog_licenseId_createdAt_idx" ON "LicenseLog"("licenseId", "createdAt");

ALTER TABLE "LicenseDevice" ADD CONSTRAINT "LicenseDevice_licenseId_fkey"
FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LicenseChallenge" ADD CONSTRAINT "LicenseChallenge_licenseId_fkey"
FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LicenseChallenge" ADD CONSTRAINT "LicenseChallenge_deviceId_fkey"
FOREIGN KEY ("deviceId") REFERENCES "LicenseDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LicenseLog" ADD CONSTRAINT "LicenseLog_licenseId_fkey"
FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LicenseLog" ADD CONSTRAINT "LicenseLog_deviceId_fkey"
FOREIGN KEY ("deviceId") REFERENCES "LicenseDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
