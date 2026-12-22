import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../server/db/index.js";
import { serviceCatalogue as services } from "../server/db/service-catalogue.js";

async function main() {
  await db("audit_log").del();
  await db("payments").del();
  await db("documents").del();
  await db("requests").del();
  await db("notary_services").del();
  await db("users").del();

  await db("notary_services").insert(services);

  const password = await bcrypt.hash("password123", 12);
  await db("users").insert([
    { email: "citizen@example.com", password_hash: password, full_name: "Meera Joshi", phone: "+91 98765 43210", role: "citizen" },
    { email: "notary@example.com", password_hash: password, full_name: "Adv. S. Ramanathan", phone: "+91 98765 11111", role: "notary" },
  ]);

  console.log(`seeded ${services.length} services and 2 users (password: password123)`);
  await db.destroy();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
