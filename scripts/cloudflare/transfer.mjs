import { identifier, replacePhotos, same } from "./common.mjs";

function normalizeRow(row, columns) {
  return Object.fromEntries(
    columns.map((column) => {
      let value = row[column.name];
      if (column.type === "DateTime" && typeof value === "string") {
        const utc = /(?:Z|[+-]\d\d:\d\d)$/.test(value)
          ? value
          : value.replace(" ", "T") + "Z";
        value = new Date(utc).toISOString();
      }
      if (value instanceof Date) value = value.toISOString();
      return [column.name, value];
    }),
  );
}
export async function transferSnapshot(
  client,
  snapshot,
  photoMap,
  { apply = false } = {},
) {
  const tables = snapshot.tables.map((table) => ({
    ...table,
    rows: replacePhotos(table.rows, photoMap),
  }));
  const report = [];
  await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
  try {
    if (apply) await client.query("SELECT pg_advisory_xact_lock(734156329)");
    for (const table of tables) {
      const fields = table.columns
        .map((column) => identifier(column.name))
        .join(", ");
      const where = table.keys
        .map((key, index) => identifier(key) + "=$" + (index + 1))
        .join(" AND ");
      let inserted = 0,
        existing = 0;
      for (const row of table.rows) {
        const values = table.columns.map((column) => {
          const value = row[column.name];
          return column.type === "Json" && (value !== null || column.required)
            ? JSON.stringify(value)
            : value;
        });
        const keys = table.keys.map((key) => row[key]);
        const found = await client.query(
          `SELECT ${fields} FROM ${identifier(table.name)} WHERE ${where}`,
          keys,
        );
        if (found.rows.length) {
          if (
            !same(
              normalizeRow(found.rows[0], table.columns),
              normalizeRow(row, table.columns),
            )
          )
            throw new Error(
              "Target data differs from the snapshot in table " +
                table.name +
                ". No rows were overwritten.",
            );
          existing++;
          continue;
        }
        if (apply) {
          const slots = table.columns.map(
            (column, index) =>
              "$" + (index + 1) + (column.type === "Json" ? "::jsonb" : ""),
          );
          await client.query(
            `INSERT INTO ${identifier(table.name)} (${fields}) VALUES (${slots.join(", ")})`,
            values,
          );
        }
        inserted++;
      }
      report.push({
        table: table.name,
        existing,
        [apply ? "inserted" : "wouldInsert"]: inserted,
      });
    }
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
export async function verifySnapshot(client, snapshot, photoMap) {
  for (const table of snapshot.tables) {
    for (const row of replacePhotos(table.rows, photoMap)) {
      const fields = table.columns
        .map((column) => identifier(column.name))
        .join(", ");
      const where = table.keys
        .map((key, index) => identifier(key) + "=$" + (index + 1))
        .join(" AND ");
      const found = await client.query(
        `SELECT ${fields} FROM ${identifier(table.name)} WHERE ${where}`,
        table.keys.map((key) => row[key]),
      );
      if (
        found.rows.length !== 1 ||
        !same(
          normalizeRow(found.rows[0], table.columns),
          normalizeRow(row, table.columns),
        )
      )
        throw new Error("Verification failed for table " + table.name);
    }
  }
  return snapshot.tables.map((table) => ({
    table: table.name,
    verified: table.rows.length,
  }));
}
