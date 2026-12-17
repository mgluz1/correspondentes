import { connect } from "./database.mjs";
import { readFileSync } from "node:fs";
const sql = connect();
try {
  await sql.unsafe(readFileSync("schema.sql", "utf8"));
} finally {
  await sql.end();
}
