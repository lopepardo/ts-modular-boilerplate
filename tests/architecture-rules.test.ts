import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

// Only the boundary rules matter here, so skip type-aware linting.
const eslint = new ESLint({
  overrideConfigFile: "eslint.config.js",
  overrideConfig: [
    {
      ...tseslint.configs.disableTypeChecked,
      files: ["src/**/*.ts", "tests/**/*.ts"],
      languageOptions: { parserOptions: { project: false } },
    },
  ],
});

const messagesOf = async (ruleId: string, filePath: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === ruleId);
};

// The rules are module-agnostic, so the tests are too: they use whichever
// modules exist on disk (the first is the subject, the second "the other one").
const modules = readdirSync("src/modules", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const [subject = "none", other = "none"] = modules;

/** The linted file may be imaginary, but every import must resolve: the rules classify its target. */
const at = (layer: string, name = subject) => `src/modules/${name}/${layer}/x.ts`;
const fileIn = (layer: string, name = subject) => {
  const dir = `src/modules/${name}/${layer}`;
  const files = existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }) : [];
  return `${dir}/${files.find((file) => file.endsWith(".ts")) ?? "missing.ts"}`;
};
const indexOf = (name: string) => `src/modules/${name}/index.ts`;
const app = at("application");
const domain = at("domain");
const http = at("http");
const infra = at("infra");
const platform = "src/platform/http/x.ts";
const shared = "src/shared/x.ts";
const test = "tests/x.test.ts";
const env = "src/platform/config/env.ts";
const transaction = "src/platform/db/database.ts";

/** `import <clause> from "<relative path>.js"`, as the code writes it. */
const importOf = (from: string, to: string, clause = "{ x }") => {
  const path = relative(dirname(from), to).replace(/\.ts$/, ".js");
  return `import ${clause} from "${path.startsWith(".") ? path : `./${path}`}";`;
};
const violations = (from: string, to: string, clause?: string) =>
  messagesOf("boundaries/dependencies", from, importOf(from, to, clause));

describe.skipIf(modules.length === 0)("module boundary rules", () => {
  it.each([
    [app, "src/platform/http/errorMapper.ts"],
    [app, env],
    [app, "src/platform/db/client.ts"],
    [app, fileIn("http")],
    [domain, fileIn("infra")],
    [domain, fileIn("application")],
    [domain, transaction],
    [http, fileIn("infra")],
    [http, env],
    [infra, env],
    [platform, indexOf(subject)],
    [platform, fileIn("infra")],
    [shared, fileIn("domain")],
    [shared, transaction],
  ])("rejects %s -> %s", async (from, to) => {
    expect(await violations(from, to)).not.toHaveLength(0);
  });

  it.each([
    [app, fileIn("domain")],
    [app, fileIn("infra")],
    [app, transaction],
    [http, fileIn("application")],
    [http, fileIn("domain")],
    [infra, "src/platform/db/client.ts"],
    [domain, "src/shared/errors.ts"],
    [platform, "src/shared/errors.ts"],
  ])("allows %s -> %s", async (from, to) => {
    expect(await violations(from, to)).toHaveLength(0);
  });

  it.each([
    [app, "fastify"],
    [app, "zod"],
    [app, "@prisma/client"],
    [app, "pg"],
    [domain, "zod"],
  ])("rejects %s -> package %s", async (from, name) => {
    const code = `import x from "${name}";`;
    expect(await messagesOf("boundaries/dependencies", from, code)).not.toHaveLength(0);
  });

  it("rejects a file outside every known folder", async () => {
    expect(await messagesOf("boundaries/no-unknown-files", "src/misc/x.ts", "")).not.toHaveLength(
      0,
    );
  });

  describe.skipIf(modules.length < 2)("between modules", () => {
    const layers = ["application", "http", "infra"];

    it.each([...layers, "domain"])(
      "rejects %s importing another module's index at runtime",
      async (layer) => {
        expect(await violations(at(layer), indexOf(other))).not.toHaveLength(0);
      },
    );

    it.each(layers)("allows %s importing a type from another module's index", async (layer) => {
      expect(await violations(at(layer), indexOf(other), "type { X }")).toHaveLength(0);
    });

    it("lets index.ts import a type from another module's index, not a value", async () => {
      expect(await violations(indexOf(subject), indexOf(other), "type { X }")).toHaveLength(0);
      expect(await violations(indexOf(subject), indexOf(other))).not.toHaveLength(0);
    });

    // Under verbatimModuleSyntax `import { type X }` compiles to `import {}`: it loads the module.
    it("rejects an inline type import, which still loads the module", async () => {
      expect(await violations(app, indexOf(other), "{ type X }")).not.toHaveLength(0);
    });

    // Every import must resolve, so the test writes a file next to the other module's index.ts.
    it("rejects a type import from another module's file other than index.ts", async () => {
      const probe = `src/modules/${other}/boundary-probe.ts`;
      writeFileSync(probe, "export type X = string;\n");
      try {
        expect(await violations(app, probe, "type { X }")).not.toHaveLength(0);
      } finally {
        rmSync(probe);
      }
    });

    it("rejects domain importing even a type from another module", async () => {
      expect(await violations(domain, indexOf(other), "type { X }")).not.toHaveLength(0);
    });

    it.each(layers)("rejects %s importing another module's internals", async (layer) => {
      for (const target of [...layers, "domain"]) {
        expect(await violations(at(layer), fileIn(target, other), "type { X }")).not.toHaveLength(
          0,
        );
      }
    });

    it("lets tests import a module's index and domain, but not its other internals", async () => {
      expect(await violations(test, indexOf(other))).toHaveLength(0);
      expect(await violations(test, fileIn("domain", other))).toHaveLength(0);
      for (const layer of layers) {
        expect(await violations(test, fileIn(layer, other))).not.toHaveLength(0);
      }
    });

    it("lets the composition root import a module's index only", async () => {
      expect(await violations("src/app.ts", indexOf(other))).toHaveLength(0);
      expect(await violations("src/app.ts", fileIn("infra", other))).not.toHaveLength(0);
      expect(await violations("src/app.ts", fileIn("domain", other))).not.toHaveLength(0);
    });
  });
});

// Table ownership: only the infra/ of the module whose prisma/schema/<module>.prisma declares a
// model may use its delegate. Like the rules, the tests read the models from the schema files.
const tableViolations = (filePath: string, code: string) =>
  messagesOf("no-restricted-syntax", filePath, code);

const modelsOf = (name: string) => {
  const file = `prisma/schema/${name}.prisma`;
  const schema = existsSync(file) ? readFileSync(file, "utf8") : "";
  return Array.from(schema.matchAll(/^model\s+(\w+)/gm), ([, model = ""]) => model);
};
const delegateOf = (model: string) => model.charAt(0).toLowerCase() + model.slice(1);

const owner = modules.find((name) => modelsOf(name).length > 0);
const table = delegateOf((owner && modelsOf(owner)[0]) ?? "none");
const stranger = modules.find((name) => name !== owner);

describe.skipIf(owner === undefined)("table ownership rules", () => {
  const read = `const rows = await prisma.${table}.findMany();`;
  const ownerAt = (layer: string) => `src/modules/${owner}/${layer}/x.ts`;

  it.each([
    ["src/app.ts", read],
    ["src/platform/http/x.ts", read],
    [ownerAt("application"), read],
    [ownerAt("domain"), read],
    [ownerAt("http"), read],
    [ownerAt("application"), `const rows = await db.client().${table}.findMany();`],
  ])("rejects %s -> %s", async (file, code) => {
    expect(await tableViolations(file, code)).not.toHaveLength(0);
  });

  it.each([
    [ownerAt("infra"), read],
    [ownerAt("infra"), `const rows = await tx.${table}.findMany();`],
    ["src/app.ts", `const rows = deps.${table};`],
    [ownerAt("infra"), `const rows = await db.client().${table}.findMany();`],
    [ownerAt("infra"), `const rows = await this.db.transactionClient().${table}.findMany();`],
  ])("allows %s -> %s", async (file, code) => {
    expect(await tableViolations(file, code)).toHaveLength(0);
  });

  it.each(modules.flatMap((name) => modelsOf(name).map((model) => [name, delegateOf(model)])))(
    "lets %s/infra use its own %s",
    async (name, delegate) => {
      const code = `const rows = await prisma.${delegate}.findMany();`;
      expect(await tableViolations(`src/modules/${name}/infra/x.ts`, code)).toHaveLength(0);
    },
  );

  describe.skipIf(stranger === undefined)("from another module", () => {
    it.each([
      read,
      `const rows = await tx.${table}.findMany();`,
      `await this.prisma.${table}.deleteMany();`,
      `const rows = await db.client().${table}.findMany();`,
      `const rows = await this.db.transactionClient().${table}.findMany();`,
    ])("rejects its infra -> %s", async (code) => {
      expect(await tableViolations(`src/modules/${stranger}/infra/x.ts`, code)).not.toHaveLength(0);
    });
  });
});
