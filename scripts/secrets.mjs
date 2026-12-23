// Prints fresh random secrets for .env.local. Nothing is saved or sent anywhere.
import { randomBytes } from "node:crypto";
console.log(`ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);
console.log(`CRON_SECRET=${randomBytes(32).toString("base64url")}`);
