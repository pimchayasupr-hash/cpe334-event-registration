-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('UNMARKED', 'PRESENT', 'ABSENT');

-- AlterTable
ALTER TABLE "Registration"
  ADD COLUMN "attendanceStatus" "AttendanceStatus" NOT NULL DEFAULT 'UNMARKED',
  ADD COLUMN "checkedInAt" TIMESTAMP(3),
  ADD COLUMN "checkedInBy" UUID;
