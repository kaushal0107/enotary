import "dotenv/config";
import type { Knex } from "knex";

const connection = {
  host: process.env.DATABASE_HOST ?? "127.0.0.1",
  port: Number(process.env.DATABASE_PORT ?? 3307),
  user: process.env.DATABASE_USER ?? "enotary",
  password: process.env.DATABASE_PASSWORD ?? "enotary",
  database: process.env.DATABASE_NAME ?? "enotary",
  ...(process.env.DATABASE_SSL === "true" ? { ssl: { rejectUnauthorized: true } } : {}),
};

const shared: Knex.Config = {
  client: "mysql2",
  connection,
  migrations: { directory: "./server/db/migrations", extension: "ts" },
};

const config: Record<string, Knex.Config> = {
  development: { ...shared, pool: { min: 0, max: 10 } },
  production: { ...shared, pool: { min: 0, max: 5 } },
};

export default config;
