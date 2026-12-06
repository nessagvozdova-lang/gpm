DROP TABLE "Session";
DROP TABLE "PasswordReset";
ALTER TABLE "User" DROP COLUMN "passwordHash";
