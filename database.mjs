import postgres from "postgres";
export function connect() {
  const path = process.env.GELIC_TEST_SOCKET;
  if (path)
    return postgres({
      path,
      database: "postgres",
      max: 3,
      connection: { search_path: process.env.GELIC_TEST_SCHEMA || "public" },
    });
  if (!process.env.DATABASE_URL) throw Error("Configure DATABASE_URL");
  return postgres(process.env.DATABASE_URL, {
    prepare: false,
    max: 5,
    ssl: "verify-full",
  });
}
