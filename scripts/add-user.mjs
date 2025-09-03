import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { hash } from "bcryptjs";

const [,, username, password] = process.argv;
if (!username || !password) {
  console.error("Usage: npm run user:add -- <username> <password>");
  process.exit(1);
}
const dir = path.join(process.cwd(), "data");
await mkdir(dir, { recursive: true });
const file = path.join(dir, "users.json");
let users = {};
try { users = JSON.parse(await readFile(file, "utf8")); } catch {}
users[username] = { hash: await hash(password, 10) };
await writeFile(file, JSON.stringify(users, null, 2));
console.log("User added:", username);


