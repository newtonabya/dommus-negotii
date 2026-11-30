/**
 * Lists everything a person can do in the app, read from the code itself, for
 * the full walkthrough's coverage checklist (docs/full-walkthrough.html):
 * - every server action (exported async function in a "use server" file) and
 *   the permission(s) it checks with authorizeAction(...);
 * - every page (src/app/**\/page.tsx) and the permission it requires, if any;
 * - every API route (src/app/api/**\/route.ts) and its HTTP methods;
 * - every permission in src/shell/rbac/permissions.ts.
 * Prints JSON. Run from the project folder:
 *   npx --yes tsx@4.23.15 scripts/demo/export-actions.mts > docs/walkthrough/actions.json
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
const { PERMISSIONS } = await import("@/shell/rbac/permissions");

const root = process.cwd();
const rel = (p: string) => path.relative(root, p).split(path.sep).join("/");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

/** /staff/loans/[id] from src/app/(staff)/staff/loans/[id]/page.tsx (route groups dropped). */
const routeOf = (file: string) =>
  "/" +
  rel(path.dirname(file))
    .replace(/^src\/app\/?/, "")
    .split("/")
    .filter((s) => s && !/^\(.*\)$/.test(s))
    .join("/");

const files = walk(path.join(root, "src"));

const actions: Array<{ id: string; file: string; name: string; permissions: string[]; public: boolean }> = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  if (!/^\s*["']use server["'];?/m.test(text.split("\n").slice(0, 3).join("\n"))) continue;
  const starts = [...text.matchAll(/^export async function (\w+)/gm)];
  starts.forEach((m, i) => {
    const body = text.slice(m.index, starts[i + 1]?.index ?? text.length);
    const permissions = [...new Set([...body.matchAll(/authorizeAction\(\s*["']([\w.]+)["']/g)].map((x) => x[1] as string))];
    const route = routeOf(file);
    actions.push({ id: `${route}#${m[1]}`, file: rel(file), name: m[1] as string, permissions, public: permissions.length === 0 });
  });
}

const pages = files
  .filter((f) => f.endsWith(`${path.sep}page.tsx`) && rel(f).startsWith("src/app/"))
  .map((f) => {
    const text = readFileSync(f, "utf8");
    const permissions = [...new Set([...text.matchAll(/(?:requireStaffPermission|hasPermission\([^,]+,)\s*\(?\s*["']([\w.]+)["']/g)].map((x) => x[1] as string))];
    const staff = /requireStaff(Permission)?\(/.test(text);
    const member = /requireUser\(|requireMember\(/.test(text);
    return { route: routeOf(f), file: rel(f), permissions, area: staff ? "staff" : member ? "member" : routeOf(f).startsWith("/staff") ? "staff" : routeOf(f).startsWith("/member") ? "member" : "public" };
  })
  .sort((a, b) => a.route.localeCompare(b.route));

const apiRoutes = files
  .filter((f) => f.endsWith(`${path.sep}route.ts`) && rel(f).startsWith("src/app/api/"))
  .map((f) => {
    const text = readFileSync(f, "utf8");
    const methods = [...text.matchAll(/^export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/gm)].map((m) => m[1] as string);
    return { route: routeOf(f), file: rel(f), methods };
  })
  .sort((a, b) => a.route.localeCompare(b.route));

const permissions = Object.entries(PERMISSIONS as unknown as Record<string, { roles: string[] }>).map(([action, rule]) => ({ action, roles: rule.roles }));

process.stdout.write(JSON.stringify({ generatedAt: new Date().toISOString(), actions, pages, apiRoutes, permissions }, null, 2) + "\n");
