import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("users", (table) => {
    table.increments("id").primary();
    table.string("email", 190).notNullable().unique();
    table.string("password_hash", 255).notNullable();
    table.string("full_name", 120).notNullable();
    table.string("phone", 20);
    table.enu("role", ["citizen", "notary"]).notNullable().defaultTo("citizen");
    table.timestamps(true, true);
  });

  await knex.schema.createTable("notary_services", (table) => {
    table.increments("id").primary();
    table.string("slug", 60).notNullable().unique();
    table.string("name", 120).notNullable();
    table.text("description").notNullable();
    table.json("required_documents").notNullable();
    table.integer("fee_amount").unsigned().notNullable();
    table.integer("turnaround_days").unsigned().notNullable().defaultTo(2);
    table.boolean("active").notNullable().defaultTo(true);
    table.timestamps(true, true);
  });

  await knex.schema.createTable("requests", (table) => {
    table.increments("id").primary();
    table.string("reference", 20).notNullable().unique();
    table.integer("user_id").unsigned().notNullable().references("id").inTable("users").onDelete("CASCADE");
    table
      .integer("service_id")
      .unsigned()
      .notNullable()
      .references("id")
      .inTable("notary_services")
      .onDelete("RESTRICT");
    table
      .enu("status", [
        "draft",
        "awaiting_payment",
        "in_review",
        "approved",
        "rejected",
        "cancelled",
      ])
      .notNullable()
      .defaultTo("draft");
    table.string("applicant_name", 120).notNullable();
    table.string("applicant_phone", 20).notNullable();
    table.text("purpose").notNullable();
    table.integer("fee_amount").unsigned().notNullable();
    table.integer("assigned_notary_id").unsigned().references("id").inTable("users").onDelete("SET NULL");
    table.text("decision_note");
    table.timestamp("submitted_at");
    table.timestamp("decided_at");
    table.timestamps(true, true);

    table.index(["user_id", "status"]);
    table.index(["status", "created_at"]);
  });

  await knex.schema.createTable("documents", (table) => {
    table.increments("id").primary();
    table.integer("request_id").unsigned().notNullable().references("id").inTable("requests").onDelete("CASCADE");
    table.string("kind", 60).notNullable();
    table.string("original_name", 255).notNullable();
    table.string("mime_type", 120).notNullable();
    table.integer("size_bytes").unsigned().notNullable();
    table.string("storage_key", 255).notNullable();
    table.string("checksum", 64).notNullable();
    table.timestamp("uploaded_at").notNullable().defaultTo(knex.fn.now());

    table.index("request_id");
  });

  await knex.schema.createTable("payments", (table) => {
    table.increments("id").primary();
    table.integer("request_id").unsigned().notNullable().references("id").inTable("requests").onDelete("CASCADE");
    table.string("provider", 20).notNullable().defaultTo("paytm");
    table.string("order_id", 64).notNullable().unique();
    table.string("txn_id", 64);
    table.integer("amount").unsigned().notNullable();
    table.enu("status", ["created", "paid", "failed", "refunded"]).notNullable().defaultTo("created");
    table.json("raw_response");
    table.timestamps(true, true);

    table.index(["request_id", "status"]);
  });

  await knex.schema.createTable("audit_log", (table) => {
    table.increments("id").primary();
    table.integer("request_id").unsigned().notNullable().references("id").inTable("requests").onDelete("CASCADE");
    table.integer("actor_id").unsigned().references("id").inTable("users").onDelete("SET NULL");
    table.string("action", 60).notNullable();
    table.text("note");
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());

    table.index(["request_id", "created_at"]);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("audit_log");
  await knex.schema.dropTableIfExists("payments");
  await knex.schema.dropTableIfExists("documents");
  await knex.schema.dropTableIfExists("requests");
  await knex.schema.dropTableIfExists("notary_services");
  await knex.schema.dropTableIfExists("users");
}
