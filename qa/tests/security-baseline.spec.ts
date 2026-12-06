import { test, expect, db, login } from "../helpers";
test("REG-007 upload rejects forged image bytes on the server", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const r = await request.post("/api/store/admin/upload", {
    multipart: {
      file: {
        name: "attack.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from("<script>alert(1)</script>"),
      },
    },
  });
  expect(r.status()).toBe(400);
});
test("REG-008 database itself rejects negative inventory", async () => {
  const row = await db.inventory.findFirstOrThrow();
  let rejected = false;
  try {
    await db.inventory.update({
      where: { id: row.id },
      data: { quantity: -1 },
    });
  } catch {
    rejected = true;
  } finally {
    await db.inventory.update({
      where: { id: row.id },
      data: { quantity: row.quantity },
    });
  }
  expect(rejected).toBe(true);
});
