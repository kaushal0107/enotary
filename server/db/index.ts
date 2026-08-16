import "dotenv/config";
import knexFactory, { type Knex } from "knex";
import config from "../../knexfile.js";

declare global {
  var __enotaryDb: Knex | undefined;
}

const env = process.env.NODE_ENV === "production" ? "production" : "development";
export const db: Knex = globalThis.__enotaryDb ?? knexFactory(config[env]);

if (process.env.NODE_ENV !== "production") globalThis.__enotaryDb = db;

export async function pingDatabase(): Promise<boolean> {
  try {
    await db.raw("select 1");
    return true;
  } catch {
    return false;
  }
}
