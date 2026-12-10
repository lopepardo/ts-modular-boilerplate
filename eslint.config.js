// ESLint flat config. Order matters: later entries override earlier ones.
import js from "@eslint/js";
import boundaries from "eslint-plugin-boundaries";
import { readdirSync, readFileSync } from "node:fs";
import tseslint from "typescript-eslint";

/** Files that get the TypeScript-aware rules. */
const tsFiles = ["src/**/*.ts", "tests/**/*.ts"];

// --- 1. Architecture: who may import whom -----------------------------------
// Each folder is an element. `boundaries/dependencies` rejects every import that no policy allows;
// policies are read in order and the last one that matches an import decides.

const elements = [
  { type: "http", pattern: "src/modules/*/http", capture: ["module"] },
  { type: "application", pattern: "src/modules/*/application", capture: ["module"] },
  { type: "domain", pattern: "src/modules/*/domain", capture: ["module"] },
  { type: "infra", pattern: "src/modules/*/infra", capture: ["module"] },
  { type: "module", pattern: "src/modules/*", capture: ["module"] }, // its index.ts
  { type: "platform", pattern: "src/platform/*", capture: ["part"] }, // config, db, http, logging
  { type: "shared", pattern: "src/shared" },
  { type: "tests", pattern: "tests" },
];
/** The composition root is two files, not a folder. */
const files = [{ category: "root", pattern: "src/{app,main}.ts" }];

const is = (...types) => ({ element: { type: types } });
const own = (...types) => ({
  element: { type: types, captured: { module: "{{ from.element.captured.module }}" } },
});
/** The `module` element is the whole module folder: name its index.ts explicitly. */
const otherModuleIndex = {
  element: {
    type: "module",
    captured: { module: "!{{ from.element.captured.module }}" },
    fileInternalPath: "index.ts",
  },
};
const root = { file: { categories: "root" } };
const platform = { element: { type: "platform" } };
const platformButConfig = { element: { type: "platform", captured: { part: "!config" } } };
const transaction = {
  element: { type: "platform", captured: { part: "db" }, fileInternalPath: "database.ts" },
};
const vendors = ["fastify", "fastify-*", "@fastify/*", "@prisma/*", "pg", "pg-*", "zod"];

const policies = [
  // Anyone: packages (vendors are banned from application/domain at the end) and shared.
  {
    allow: { to: [{ module: { origin: ["external", "core"] } }, { element: { type: "shared" } }] },
  },
  { from: root, allow: { to: [root, is("module"), platform] } },
  { from: is("tests"), allow: { to: [root, is("tests", "module", "domain"), platform] } },
  { from: is("platform"), allow: { to: platform } },
  // Inside a module: index.ts wires the layers; http -> application -> infra; all of them -> domain.
  {
    from: is("module"),
    allow: { to: [own("http", "application", "infra", "domain"), platformButConfig] },
  },
  { from: is("http"), allow: { to: [own("http", "application", "domain"), platformButConfig] } },
  {
    from: is("application"),
    allow: { to: [own("application", "infra", "domain"), transaction] },
  },
  { from: is("infra"), allow: { to: [own("infra", "domain"), platformButConfig] } },
  { from: is("domain"), allow: { to: own("domain") } },
  // Another module: only its index.ts and only `import type`; app.ts passes the instance.
  {
    from: is("module", "http", "application", "infra"),
    dependency: { kind: "type" },
    allow: { to: otherModuleIndex },
  },
  {
    from: is("application", "domain"),
    disallow: { to: { module: { origin: "external", source: vendors } } },
    message: "fastify, prisma, pg and zod belong in http or infra, not in application or domain.",
  },
];

const architecture = {
  files: tsFiles,
  plugins: { boundaries },
  settings: {
    "boundaries/elements": elements,
    "boundaries/files": files,
    "boundaries/legacy-templates": false,
    "import/resolver": { typescript: { project: "./tsconfig.eslint.json" } },
  },
  rules: {
    "boundaries/dependencies": [
      "error",
      { default: "disallow", checkAllOrigins: true, checkUnknownLocals: true, policies },
    ],
    "boundaries/no-unknown-files": "error",
  },
};

// --- 2. Table ownership -----------------------------------------------------
// Only the infra/ of the module whose prisma/schema/<module>.prisma declares a model may use its
// delegate (`prisma.book`, `tx.book`, `this.prisma.book`, `db.client().book`). Tests are exempt.

const modules = readdirSync(`${import.meta.dirname}/src/modules`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** Models owned by each module, read from its schema file (a module without tables has none). */
const modelsOf = (name) => {
  let schema = "";
  try {
    schema = readFileSync(`${import.meta.dirname}/prisma/schema/${name}.prisma`, "utf8");
  } catch {
    // No schema file: no tables.
  }
  return [...schema.matchAll(/^model\s+(\w+)/gm)].map((match) => match[1]);
};

const clientNames = "/^(prisma|tx|db|client)$/";
const clientAccessors = "/^(client|transactionClient)$/";

/** `Book` -> `prisma.book`, `this.prisma.book` or `db.client().book`. */
const touchesTable = (model) => ({
  selector: `MemberExpression[property.name='${model.charAt(0).toLowerCase() + model.slice(1)}']:matches([object.name=${clientNames}], [object.property.name=${clientNames}], [object.callee.property.name=${clientAccessors}])`,
  message: `Table ${model} belongs to another module; use that module's public API.`,
});

/** An empty list must switch the rule off: severity alone would inherit the previous options. */
const restrictTables = (models) => ({
  "no-restricted-syntax": models.length === 0 ? "off" : ["error", ...models.map(touchesTable)],
});

const tableOwnership = [
  // Default: nobody touches any table...
  { files: ["src/**/*.ts"], rules: restrictTables(modules.flatMap(modelsOf)) },
  // ...except a module's infra, which may use its own tables.
  ...modules.map((name) => ({
    files: [`src/modules/${name}/infra/**/*.ts`],
    rules: restrictTables(modules.filter((other) => other !== name).flatMap(modelsOf)),
  })),
];

// --- 3. Base config ---------------------------------------------------------

const ignores = {
  ignores: ["dist/**", "node_modules/**", "coverage/**", "**/*.d.ts"],
};

/** `recommendedTypeChecked` needs type information: only the files in tsconfig.eslint.json. */
const typescriptPresets = [
  ...tseslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: tsFiles,
  })),
];

const typescriptProject = {
  files: tsFiles,
  languageOptions: {
    globals: {
      console: "readonly",
      process: "readonly",
    },
    parserOptions: {
      project: "./tsconfig.eslint.json",
      tsconfigRootDir: import.meta.dirname,
    },
  },
  rules: {
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/consistent-type-definitions": ["error", "type"],
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    "@typescript-eslint/require-await": "off", // async handlers/use cases without await are fine
  },
};

export default [
  ignores,
  js.configs.recommended,
  ...typescriptPresets,
  typescriptProject,
  architecture,
  ...tableOwnership,
];
