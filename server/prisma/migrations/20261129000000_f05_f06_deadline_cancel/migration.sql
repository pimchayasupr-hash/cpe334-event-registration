-- Additive Sprint 2 migration for F-05 (Registration Cancellation + AD-05) & F-06 (Registration Deadline)

ALTER TYPE "RegistrationStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "Event" ADD COLUMN "registrationDeadline" TIMESTAMP(3);

ALTER TABLE "Registration" ADD COLUMN "cancelledAt" TIMESTAMP(3);

-- AD-05: Replace composite unique constraint with partial unique index enforcing uniqueness only for ACTIVE registrations
DROP INDEX IF EXISTS "Registration_eventId_userId_key";
CREATE UNIQUE INDEX "Registration_eventId_userId_active_key" ON "Registration" ("eventId", "userId") WHERE "status" = 'ACTIVE';
CREATE INDEX IF NOT EXISTS "Registration_eventId_userId_idx" ON "Registration" ("eventId", "userId");
