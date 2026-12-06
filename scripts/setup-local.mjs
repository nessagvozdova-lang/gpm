import { readFile, writeFile } from "node:fs/promises";
let env;
try {
  env = await readFile(".env", "utf8");
} catch {
  env = await readFile(".env.example", "utf8");
}
await writeFile(".env", env, { mode: 0o600 });
console.log(
  "Local configuration ready. Supabase Auth manages users. Grant administrator access through the Supabase dashboard.",
);

if (env.includes('DATABASE_URL="file:./dev.db"'))
  await writeFile("prisma/dev.db", "", { flag: "a" });
