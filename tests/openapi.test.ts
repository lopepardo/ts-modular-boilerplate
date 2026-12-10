import { afterAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/testApp.js";

const { app, cleanup } = await createTestApp();

describe("OpenAPI contract", () => {
  afterAll(cleanup);

  // Run `pnpm openapi` to regenerate docs/openapi.json after changing a route or its schemas.
  it("matches the committed docs/openapi.json", async () => {
    await app.ready();

    await expect(JSON.stringify(app.swagger(), null, 2) + "\n").toMatchFileSnapshot(
      "../docs/openapi.json",
    );
  });
});
