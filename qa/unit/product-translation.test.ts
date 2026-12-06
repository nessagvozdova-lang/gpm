import { afterEach, expect, test, vi } from "vitest";
import { translateProduct } from "../../src/lib/translate-product";

afterEach(() => vi.unstubAllGlobals());

test("reads the structured translation from the Responses API", async () => {
  const source = { name: "Рюкзак GPM", description: "Объём 15 л." };
  const drafts = {
    ro: { name: "Rucsac GPM", description: "Volum 15 l." },
    en: { name: "GPM backpack", description: "Capacity 15 L." },
  };
  const fetchMock = vi.fn().mockResolvedValue(
    Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(drafts) }],
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  await expect(translateProduct("synthetic-test-key", source)).resolves.toEqual(
    drafts,
  );
  const [url, request] = fetchMock.mock.calls[0];
  expect(url).toBe("https://api.openai.com/v1/responses");
  expect(JSON.parse(request.body)).toMatchObject({
    store: false,
    input: JSON.stringify(source),
    text: { format: { type: "json_schema", strict: true } },
  });
});

test("rejects incomplete translations before they reach the editor", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ status: "incomplete" })),
  );
  await expect(
    translateProduct("synthetic-test-key", { name: "Рюкзак", description: "" }),
  ).rejects.toThrow("Incomplete translation");
});
