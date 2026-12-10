// ESLint flat config. Order matters: later entries override earlier ones.
import js from "@eslint/js";
import { readdirSync, readFileSync } from "node:fs";
import tseslint from "typescript-eslint";

// --- 1. Discovery -----------------------------------------------------------

const modulesDir = `${import.meta.dirname}/src/modules`;

/** Every folder in src/modules is a module. */
const modules = readdirSync(modulesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** Files that get the TypeScript-aware rules. */
const tsFiles = ["src/**/*.ts", "tests/**/*.ts"];

// --- 2. Import rules: one restricted pattern each ---------------------------

/** Outside the modules (app.ts, main.ts), only a module's `index.js` may be imported. */
const internalsOf = (name) => ({
  group: [`**/${name}/**`, `!**/${name}/index.js`],
  message: `Import ${name} only through its public entry point (index.ts).`,
});

/** Another module's internals are never importable; only its `index.js` is, and only as a type. */
const anotherModuleInternals = (name) => ({
  group: [`**/${name}/**`, `!**/${name}/index.js`],
  message: `Do not import internals of module ${name}; use its index.ts.`,
});

const anotherModuleIndex = (name) => ({
  group: [`**/${name}/index.js`],
  allowTypeImports: true,
  message: `Import only types from module ${name}; wire its runtime values in app.ts.`,
});

/** domain/ is pure: it does not even take types from another module. */
const anotherModule = (name) => ({
  group: [`**/${name}/**`],
  message: `domain code must not import module ${name}.`,
});

const httpLayer = {
  group: ["**/http", "**/http/**"],
  message: "application and domain code must not import from http.",
};

const infraLayer = {
  group: ["**/infra", "**/infra/**"],
  message: "domain code must not import from infra.",
};

/** application may use platform/db (the transaction handle) but nothing web- or process-related. */
const platformAdapters = {
  group: [
    "**/platform/http",
    "**/platform/http/**",
    "**/platform/logging",
    "**/platform/logging/**",
    "**/platform/config",
    "**/platform/config/**",
  ],
  message: "application code must not import platform/http, platform/logging or platform/config.",
};

const platformLayer = {
  group: ["**/platform", "**/platform/**"],
  message: "domain code must not import from platform.",
};

const configLayer = {
  group: ["**/platform/config", "**/platform/config/**"],
  message: "modules must not import platform/config; receive values through deps.",
};

const infraFromHttp = {
  group: ["**/infra", "**/infra/**"],
  message: "http code must not import from infra; go through the use cases.",
};

const modulesFromInfrastructure = {
  group: ["**/modules", "**/modules/**"],
  message: "platform and shared must not import modules; the composition root wires them.",
};

const innerLayer = {
  group: ["**/application", "**/application/**"],
  message: "domain code must not import from application.",
};

/** Wildcards also cover subpaths and sibling packages (e.g. `fastify-plugin`). */
const vendorPackages = {
  group: [
    "fastify",
    "fastify/**",
    "fastify-*",
    "@fastify/*",
    "@prisma/*",
    "pg",
    "pg/**",
    "pg-*",
    "zod",
    "zod/**",
  ],
  message:
    "fastify, prisma, pg and zod packages belong in http or infra, not in application/domain.",
};

// --- 3. Rule builders -------------------------------------------------------

/**
 * ESLint does not merge a rule's options across configs that match the same file (the last one
 * wins), so each layer below repeats every pattern that applies to it. The typescript-eslint
 * version of the rule is used because it supports `allowTypeImports` per pattern.
 */
const restrict = (patterns) => ({
  "no-restricted-imports": "off",
  "@typescript-eslint/no-restricted-imports": ["error", { patterns }],
});

const otherModules = (name) =>
  modules
    .filter((other) => other !== name)
    .flatMap((other) => [anotherModuleInternals(other), anotherModuleIndex(other)]);

/** domain/ takes nothing from another module, not even types. */
const otherModulesAtAll = (name) => modules.filter((other) => other !== name).map(anotherModule);

/** Per module, from least to most strict: whole module, http/, application/, domain/. */
const moduleBoundaries = modules.flatMap((name) => {
  const others = otherModules(name);
  return [
    {
      files: [`src/modules/${name}/**/*.ts`],
      rules: restrict([...others, configLayer]),
    },
    {
      files: [`src/modules/${name}/http/**/*.ts`],
      rules: restrict([...others, configLayer, infraFromHttp]),
    },
    {
      files: [`src/modules/${name}/application/**/*.ts`],
      rules: restrict([...others, httpLayer, platformAdapters, vendorPackages]),
    },
    {
      files: [`src/modules/${name}/domain/**/*.ts`],
      rules: restrict([
        ...otherModulesAtAll(name),
        httpLayer,
        infraLayer,
        platformLayer,
        innerLayer,
        vendorPackages,
      ]),
    },
  ];
});

const outsideModulesBoundary = {
  files: ["src/app.ts", "src/main.ts"],
  rules: restrict(modules.map(internalsOf)),
};

/** Tests may also import a module's `domain/`: pure code, unit-tested without the database. */
const testsBoundary = {
  files: ["tests/**/*.ts"],
  rules: restrict(
    modules.map((name) => ({
      // `domain` itself too: gitignore patterns cannot re-include files of an excluded dir.
      group: [
        `**/${name}/**`,
        `!**/${name}/index.js`,
        `!**/${name}/domain`,
        `!**/${name}/domain/**`,
      ],
      message: `Tests import ${name} only through its public entry point (index.ts) or its domain/.`,
    })),
  ),
};

const infrastructureBoundary = {
  files: ["src/platform/**/*.ts", "src/shared/**/*.ts"],
  rules: restrict([modulesFromInfrastructure]),
};

// --- 4. Table ownership -----------------------------------------------------
// Only the infra/ of the module whose prisma/schema/<module>.prisma declares a model may use its
// delegate (`prisma.book`, `tx.book`, `this.prisma.book`, `db.client().book`). Tests are exempt to delete their rows.

const schemaDir = `${import.meta.dirname}/prisma/schema`;

/** Models owned by each module, read from its schema file (`base.prisma` has none). */
const modelsByModule = Object.fromEntries(
  modules.map((name) => {
    let schema = "";
    try {
      schema = readFileSync(`${schemaDir}/${name}.prisma`, "utf8");
    } catch {
      // A module without tables has no schema file.
    }
    return [name, [...schema.matchAll(/^model\s+(\w+)/gm)].map((match) => match[1])];
  }),
);

/** `Book` -> `book`: the property name on the Prisma client. */
const delegateName = (model) => model.charAt(0).toLowerCase() + model.slice(1);

const clientNames = "/^(prisma|tx|db|client)$/";
const clientAccessors = "/^(client|transactionClient)$/";

/** Selector for `<client>.<delegate>`, `this.<client>.<delegate>` and `db.client().<delegate>`. */
const touchesTable = (model) => ({
  selector: `MemberExpression[property.name='${delegateName(model)}']:matches([object.name=${clientNames}], [object.property.name=${clientNames}], [object.callee.property.name=${clientAccessors}])`,
  message: `Table ${model} belongs to another module; use that module's public API.`,
});

/** An empty list must switch the rule off: severity alone would inherit the previous options. */
const restrictTables = (models) => ({
  "no-restricted-syntax": models.length === 0 ? "off" : ["error", ...models.map(touchesTable)],
});

const allModels = Object.values(modelsByModule).flat();

const tableOwnership = [
  // Default: nobody touches any table...
  { files: ["src/**/*.ts"], rules: restrictTables(allModels) },
  // ...except a module's infra, which may use its own tables.
  ...modules.map((name) => ({
    files: [`src/modules/${name}/infra/**/*.ts`],
    rules: restrictTables(
      Object.entries(modelsByModule)
        .filter(([owner]) => owner !== name)
        .flatMap(([, models]) => models),
    ),
  })),
];

// --- 5. Base config ---------------------------------------------------------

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

// --- 6. Export: general → specific -----------------------------------------

export default [
  ignores,
  js.configs.recommended,
  ...typescriptPresets,
  typescriptProject,
  outsideModulesBoundary,
  testsBoundary,
  infrastructureBoundary,
  ...moduleBoundaries,
  ...tableOwnership,
];
