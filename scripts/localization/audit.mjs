import ts from "typescript";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Rebuild from current call sites; never merge a previous extraction snapshot.
const componentFiles = [
  "admin",
  "product-editor",
  "category-editor",
  "home-hero-editor",
  "home-travel-editor",
  "catalog",
  "customer",
  "delivery",
  "information",
  "social-links",
  "shell",
  "compliance",
  "compliance-admin",
  "cookie-consent",
].map((name) => `src/components/${name}.tsx`);
const files = [
  ...componentFiles,
  "src/components/store-provider.tsx",
  "src/app/error.tsx",
  "src/app/not-found.tsx",
  "src/app/[[...slug]]/page.tsx",
  "src/app/layout.tsx",
  "src/lib/localization.ts",
  "src/lib/i18n.ts",
  "src/app/api/store/[...path]/route.ts",
  "src/lib/commerce.ts",
  "src/lib/auth.ts",
  "src/lib/compliance.ts",
  "src/lib/legal-copy.ts",
  "src/lib/home-travel.ts",
  "src/lib/compliance-labels.ts",
  "src/app/api/compliance/[...path]/route.ts",
  "src/lib/upload.ts",
  "src/lib/validation.ts",
  "prisma/seed.ts",
];
const config = ts.readConfigFile("tsconfig.json", ts.sys.readFile).config;
const options = ts.parseJsonConfigFileContent(
  config,
  ts.sys,
  process.cwd(),
).options;
const program = ts.createProgram(files, options);
const checker = program.getTypeChecker();
const ro = JSON.parse(await readFile("src/lib/locales/ro.json", "utf8"));
const ru = JSON.parse(await readFile("src/lib/locales/ru.json", "utf8"));
const invariant = new Set([
  "GPM",
  "GPM /",
  "gpm",
  "EN",
  "RO",
  "RU",
  "EUR €",
  "MDL L",
  "SKU",
]);
const normalize = (text) => text.replace(/\s+/g, " ").trim();
const rawJSX = [],
  dynamic = [],
  references = new Map(),
  legacyKeys = new Set();
const UNKNOWN = "\u0000dynamic\u0000";
function unbox(node) {
  while (
    node &&
    (ts.isAsExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isSatisfiesExpression(node))
  )
    node = node.expression;
  return node;
}
function declaration(node) {
  let symbol = checker.getSymbolAtLocation(node);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias)
    symbol = checker.getAliasedSymbol(symbol);
  return symbol?.declarations?.[0];
}
function initializer(node) {
  const decl = declaration(node);
  return decl && ts.isVariableDeclaration(decl)
    ? unbox(decl.initializer)
    : undefined;
}
function rows(node, seen = new Set()) {
  node = unbox(node);
  if (!node || seen.has(node)) return [];
  seen = new Set(seen).add(node);
  if (ts.isArrayLiteralExpression(node)) return [...node.elements];
  if (ts.isIdentifier(node)) return rows(initializer(node), seen);
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ["find", "slice", "filter"].includes(node.expression.name.text)
  )
    return rows(node.expression.expression, seen);
  return [];
}
function bindingValues(decl, seen) {
  let parameter = decl,
    index;
  if (ts.isBindingElement(decl) && ts.isArrayBindingPattern(decl.parent)) {
    index = decl.parent.elements.indexOf(decl);
    parameter = decl.parent.parent;
  }
  if (!ts.isParameter(parameter)) return [UNKNOWN];
  const callback = parameter.parent,
    call = callback.parent;
  if (
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.name.text !== "map"
  )
    return [UNKNOWN];
  return rows(call.expression.expression).flatMap((row) => {
    const item = unbox(row);
    return index === undefined
      ? values(item, seen)
      : ts.isArrayLiteralExpression(item)
        ? values(item.elements[index], seen)
        : [UNKNOWN];
  });
}
function values(node, seen = new Set()) {
  node = unbox(node);
  if (!node || seen.has(node)) return [UNKNOWN];
  seen = new Set(seen).add(node);
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isNumericLiteral(node)) return [UNKNOWN];
  if (ts.isPropertyAccessExpression(node) && node.name.text === "role")
    return ["ADMIN", "CUSTOMER"];
  if (ts.isConditionalExpression(node))
    return [...values(node.whenTrue, seen), ...values(node.whenFalse, seen)];
  if (ts.isBinaryExpression(node)) {
    // Comparison operands and conditions are identifiers, never returned copy.
    if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
      return values(node.right, seen);
    if (
      [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
        node.operatorToken.kind,
      )
    )
      return [...values(node.left, seen), ...values(node.right, seen)];
    return [UNKNOWN];
  }
  if (ts.isIdentifier(node)) {
    const decl = declaration(node);
    if (decl && ts.isVariableDeclaration(decl))
      return values(decl.initializer, seen);
    if (decl && (ts.isBindingElement(decl) || ts.isParameter(decl)))
      return bindingValues(decl, seen);
    return [UNKNOWN];
  }
  if (ts.isTemplateExpression(node)) {
    let result = [node.head.text];
    for (const span of node.templateSpans) {
      const possibilities = values(span.expression, seen);
      result = result
        .flatMap((prefix) =>
          possibilities.map((part) => prefix + part + span.literal.text),
        )
        .slice(0, 100);
    }
    return result;
  }
  if (ts.isElementAccessExpression(node)) {
    if (
      node.argumentExpression &&
      ts.isNumericLiteral(node.argumentExpression)
    ) {
      const index = Number(node.argumentExpression.text);
      return rows(node.expression).flatMap((row) =>
        ts.isArrayLiteralExpression(unbox(row))
          ? values(unbox(row).elements[index], seen)
          : [UNKNOWN],
      );
    }
    const object = ts.isIdentifier(node.expression)
      ? initializer(node.expression)
      : unbox(node.expression);
    if (object && ts.isObjectLiteralExpression(object))
      return object.properties.flatMap((prop) =>
        ts.isPropertyAssignment(prop) ? values(prop.initializer, seen) : [],
      );
    return [UNKNOWN];
  }
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression)
  ) {
    const name = node.expression.name.text;
    if (name === "toLowerCase" || name === "toUpperCase")
      return values(node.expression.expression, seen).map((value) =>
        value === UNKNOWN
          ? value
          : name === "toLowerCase"
            ? value.toLowerCase()
            : value.toUpperCase(),
      );
    if (
      name === "replaceAll" &&
      node.arguments.length === 2 &&
      node.arguments.every(ts.isStringLiteralLike)
    )
      return values(node.expression.expression, seen).map((value) =>
        value.replaceAll(node.arguments[0].text, node.arguments[1].text),
      );
  }
  return [UNKNOWN];
}
function objectProperty(object, name) {
  return object?.properties?.find(
    (prop) =>
      ts.isPropertyAssignment(prop) &&
      (prop.name.text || prop.name.getText()) === name,
  )?.initializer;
}
const i18n = program.getSourceFile("src/lib/i18n.ts");
let messages;
function findMessages(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText() === "messages")
    messages = unbox(node.initializer);
  ts.forEachChild(node, findMessages);
}
findMessages(i18n);
const legacy = {};
for (const locale of ["en", "ro", "ru"]) {
  const object = objectProperty(messages, locale);
  legacy[locale] = Object.fromEntries(
    object.properties.map((prop) => [prop.name.text, prop.initializer.text]),
  );
}
// Use the existing legacy entries directly instead of copying them into JSON.
const dictionaries = { ro: { ...ro }, ru: { ...ru } };
for (const locale of ["ro", "ru"])
  for (const key of Object.keys(legacy.en))
    dictionaries[locale][legacy.en[key]] = legacy[locale][key];
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const templates = Object.keys(ro)
  .filter((key) => /\{\d+\}/.test(key))
  .sort(
    (a, b) =>
      b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length,
  )
  .map((key) => ({
    key,
    regex: new RegExp(
      "^" +
        key
          .split(/(\{\d+\})/)
          .map((part) => (/^\{\d+\}$/.test(part) ? "(.+?)" : escape(part)))
          .join("") +
        "$",
    ),
  }));
function resolve(text) {
  if (text in dictionaries.ro && text in dictionaries.ru) return text;
  const status = text.toLowerCase().replaceAll("_", " ");
  if (
    text === text.toUpperCase() &&
    status in dictionaries.ro &&
    status in dictionaries.ru
  )
    return status;
  const title = text[0]?.toUpperCase() + text.slice(1);
  if (
    /^[a-z]/.test(text) &&
    title in dictionaries.ro &&
    title in dictionaries.ru
  )
    return title;
  for (const template of templates) {
    if (template.key === "{0} in {1}" && !/^(The |GPM )/.test(text)) continue;
    if (template.regex.test(text) && template.key in dictionaries.ru)
      return template.key;
  }
  return text;
}
function add(text, node, kind) {
  let slot = 0;
  text = normalize(text).replaceAll(UNKNOWN, () => `{${slot++}}`);
  if (
    !/[A-Za-z]/.test(text) ||
    invariant.has(text) ||
    /^\d+(?:\s*[×x]\s*\d+)*\s*cm$/.test(text) ||
    /^\d+\s*L$/.test(text)
  )
    return;
  const key = resolve(text),
    file = node.getSourceFile();
  const ref = {
    file: file.fileName,
    line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    kind,
  };
  const refs = references.get(key) || [];
  if (!refs.some((item) => item.file === ref.file && item.line === ref.line))
    refs.push(ref);
  references.set(key, refs);
}
function consume(node, origin, kind = "call") {
  const candidates = values(node);
  if (candidates.every((text) => text === UNKNOWN))
    dynamic.push({
      file: origin.getSourceFile().fileName,
      line:
        origin.getSourceFile().getLineAndCharacterOfPosition(origin.getStart())
          .line + 1,
      expression: node.getText().slice(0, 140),
    });
  for (const text of candidates) add(text, origin, kind);
}
for (const path of files) {
  const sf = program.getSourceFile(path);
  function visit(node) {
    if (ts.isJsxText(node) && /[A-Za-z]/.test(node.text))
      rawJSX.push({
        file: path,
        line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        text: normalize(node.text),
      });
    if (
      ts.isJsxAttribute(node) &&
      ["alt", "title", "label", "placeholder", "aria-label"].includes(
        node.name.getText(),
      ) &&
      node.initializer &&
      ts.isStringLiteralLike(node.initializer) &&
      /[A-Za-z]/.test(node.initializer.text)
    )
      rawJSX.push({ file: path, text: node.initializer.text });
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText();
      if (["tr", "t"].includes(name) && node.arguments[0])
        consume(node.arguments[0], node);
      if (name === "translate" && node.arguments[1])
        consume(node.arguments[1], node, "shared-helper");
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "t"
    ) {
      const key = node.name.text;
      legacyKeys.add(key);
      if (legacy.en[key]) add(legacy.en[key], node, "legacy-property");
      else add(`MISSING_LEGACY:${key}`, node, "legacy-property");
    }
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText() === "text" &&
      node.parent.parent.tagName?.getText() === "LocalizedText" &&
      node.initializer &&
      ts.isStringLiteralLike(node.initializer)
    )
      add(node.initializer.text, node, "localized-text");
    // These server messages are rendered by the shared error/toast translator.
    if (
      path.includes("api/store") ||
      path.includes("api/compliance") ||
      /src\/lib\/(commerce|auth|upload|validation|compliance)\.ts$/.test(path)
    ) {
      if (
        ts.isNewExpression(node) &&
        ["HttpError", "CouponError", "ComplianceError"].includes(
          node.expression.getText(),
        ) &&
        node.arguments?.[0]
      )
        consume(node.arguments[0], node, "public-error");
      if (
        ts.isPropertyAssignment(node) &&
        ["error", "message"].includes(node.name.getText()) &&
        ts.isStringLiteralLike(node.initializer)
      )
        add(node.initializer.text, node, "public-response");
      if (
        path.endsWith("validation.ts") &&
        ts.isStringLiteralLike(node) &&
        ts.isCallExpression(node.parent) &&
        /\s/.test(node.text)
      )
        add(node.text, node, "validation-message");
    }
    // Only display columns of the seed catalog; never slugs, IDs, routes or CSS.
    if (
      path === "prisma/seed.ts" &&
      ts.isVariableDeclaration(node) &&
      ["products", "cats"].includes(node.name.getText())
    ) {
      for (const row of rows(node.initializer))
        if (ts.isArrayLiteralExpression(unbox(row))) {
          for (const index of node.name.getText() === "cats"
            ? [1]
            : [1, 5, 6, 7, 9]) {
            const cell = unbox(row).elements[index];
            if (cell) consume(cell, cell, "catalog-display");
          }
        }
    }
    if (
      path === "prisma/seed.ts" &&
      ts.isPropertyAssignment(node) &&
      ["description", "title", "text", "alt"].includes(node.name.getText())
    )
      consume(node.initializer, node, "catalog-copy");
    if (
      path === "src/lib/localization.ts" &&
      ts.isVariableDeclaration(node) &&
      node.name.getText() === "statusKeys"
    ) {
      for (const entry of rows(node.initializer))
        consume(entry, entry, "controlled-state");
    }
    if (
      ts.isCallExpression(node) &&
      ["tr", "t"].includes(node.expression.getText()) &&
      node.arguments[0] &&
      ts.isPropertyAccessExpression(node.arguments[0]) &&
      node.arguments[0].name.text === "role"
    ) {
      for (const role of ["ADMIN", "CUSTOMER"]) add(role, node, "role-domain");
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (path.endsWith("legal-copy.ts") || path.endsWith("compliance-labels.ts")) {
    const collect = (node) => {
      if (
        ts.isStringLiteralLike(node) &&
        (path.endsWith("compliance-labels.ts") || node.text.length > 15)
      )
        add(node.text, node, "legal-copy");
      ts.forEachChild(node, collect);
    };
    collect(sf);
  }
}
const keys = [...references.keys()].sort();
const slots = (text) =>
  [...text.matchAll(/\{\d+\}/g)]
    .map((match) => match[0])
    .sort()
    .join(",");
const missing = keys.filter(
  (key) => !dictionaries.ro[key]?.trim() || !dictionaries.ru[key]?.trim(),
);
const parityErrors = keys.filter(
  (key) =>
    !missing.includes(key) &&
    (slots(key) !== slots(dictionaries.ro[key]) ||
      slots(key) !== slots(dictionaries.ru[key])),
);
const legacyErrors = [...legacyKeys].filter(
  (key) => !legacy.ro[key] || !legacy.ru[key],
);
const result = {
  date: new Date().toISOString(),
  scope:
    "Current translation call sites, reachable label arrays/maps, referenced legacy properties, public errors and seed display content; no previous snapshot or comparison operands.",
  files: files.length,
  actualKeys: keys.length,
  legacyProperties: legacyKeys.size,
  missing,
  parityErrors,
  legacyErrors,
  unlocalizedJSX: rawJSX,
  dynamicExpressions: dynamic,
  invariant: [...invariant],
  keys: keys.map((key) => ({ key, references: references.get(key) })),
};
await mkdir("qa/evidence/localization", { recursive: true });
await writeFile(
  "scripts/localization/used-static.json",
  JSON.stringify(keys, null, 2) + "\n",
);
await writeFile(
  "qa/evidence/localization/actual-key-audit.json",
  JSON.stringify(result, null, 2) + "\n",
);
await writeFile(
  "qa/evidence/localization/static-audit.json",
  JSON.stringify(
    {
      date: result.date,
      actualKeys: keys.length,
      legacyProperties: legacyKeys.size,
      missing,
      parityErrors,
      legacyErrors,
      unlocalizedJSX: rawJSX,
      details: "actual-key-audit.json",
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify(
    {
      actualKeys: keys.length,
      legacyProperties: legacyKeys.size,
      missing,
      parityErrors,
      legacyErrors,
      unlocalizedJSX: rawJSX,
      dynamicExpressions: dynamic.length,
    },
    null,
    2,
  ),
);
if (
  missing.length ||
  parityErrors.length ||
  legacyErrors.length ||
  rawJSX.length
)
  process.exitCode = 1;
