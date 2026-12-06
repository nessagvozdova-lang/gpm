import { parse } from "@babel/parser";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
const files = [];
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (p.endsWith(".tsx")) files.push(p);
  }
}
await walk("src");
const rows = [];
const interactive = new Set([
  "a",
  "Link",
  "button",
  "Button",
  "input",
  "select",
  "textarea",
  "summary",
  "form",
  "Field",
  "Dialog.Close",
]);
function tagName(n) {
  return n?.type === "JSXIdentifier"
    ? n.name
    : n?.type === "JSXMemberExpression"
      ? `${tagName(n.object)}.${tagName(n.property)}`
      : "";
}
for (const file of files) {
  const source = await readFile(file, "utf8"),
    ast = parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
    });
  function visit(node, fn = "module") {
    if (!node || typeof node !== "object") return;
    if (node.type === "FunctionDeclaration" && node.id) fn = node.id.name;
    if (node.type === "JSXElement") {
      const tag = tagName(node.openingElement.name),
        attributes = node.openingElement.attributes;
      const values = Object.fromEntries(
        attributes
          .filter((a) => a.type === "JSXAttribute")
          .map((a) => [
            a.name.name,
            a.value?.type === "StringLiteral"
              ? a.value.value
              : a.value?.type === "JSXExpressionContainer"
                ? source.slice(a.value.expression.start, a.value.expression.end)
                : true,
          ]),
      );
      if (
        interactive.has(tag) ||
        attributes.some((a) => a.name?.name === "onClick")
      ) {
        const text = node.children
          .filter((c) => c.type === "JSXText")
          .map((c) => c.value.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" ");
        rows.push({
          id: `I${String(rows.length + 1).padStart(3, "0")}`,
          file,
          line: node.loc.start.line,
          component: fn,
          tag,
          label:
            values["aria-label"] ||
            values.label ||
            values.placeholder ||
            text ||
            values.name ||
            tag,
          href: values.href || "",
          handler: values.onClick
            ? "click"
            : values.onSubmit
              ? "submit"
              : values.onChange
                ? "change"
                : "native",
          status: "UNTESTED",
          test: "",
          result: "",
        });
      }
    }
    for (const [k, v] of Object.entries(node)) {
      if (["loc", "tokens", "comments"].includes(k)) continue;
      if (Array.isArray(v)) for (const c of v) visit(c, fn);
      else if (v && typeof v === "object") visit(v, fn);
    }
  }
  visit(ast);
}
await mkdir("qa/evidence", { recursive: true });
await writeFile(
  "qa/evidence/interaction-inventory.json",
  JSON.stringify(rows, null, 2),
);
console.log(
  `${rows.length} interactive definitions inventoried from ${files.length} TSX files.`,
);
