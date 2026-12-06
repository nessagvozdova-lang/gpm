// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import { readFile, readdir } from "node:fs/promises";
const pg = new PGlite();
beforeAll(async () => {
  await pg.waitReady;
  await pg.exec(
    `create role anon;create role authenticated;create schema auth;grant usage on schema auth to anon,authenticated;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`,
  );
  for (const dir of (await readdir("prisma/postgresql/migrations")).sort())
    if (!dir.endsWith(".toml"))
      await pg.exec(
        await readFile(
          `prisma/postgresql/migrations/${dir}/migration.sql`,
          "utf8",
        ),
      );
  await pg.exec(await readFile("supabase/auth-schema.sql", "utf8"));
  await pg.exec(await readFile("supabase/owner-provisioning.sql", "utf8"));
  await pg.exec(
    `insert into auth.users(id,email,email_confirmed_at) values('11111111-1111-4111-8111-111111111111','customer@example.test',now()),('33333333-3333-4333-8333-333333333333','other@example.test',now());insert into public.gpm_profiles(user_id,display_name,role) values('11111111-1111-4111-8111-111111111111','Customer','CUSTOMER'),('33333333-3333-4333-8333-333333333333','Other','CUSTOMER');insert into "Category"(id,slug,name,image) values('qa-category','qa','QA','/images/handbag-gpm.jpg');insert into "Product"(id,slug,name,description,price,material,dimensions,"categoryId") values('qa-product','qa-product','QA product','QA product description',10000,'Canvas','20 cm','qa-category');insert into "ProductVariant"(id,"productId",color,hex,size,sku) values('qa-variant','qa-product','Cognac','#9e6139','One size','QA-SKU');insert into "Inventory"(id,"variantId",quantity) values('qa-inventory','qa-variant',1);`,
  );
}, 30000);
beforeEach(async () => {
  await pg.exec(
    "reset role;select set_config('request.jwt.claim.sub','',false);",
  );
});
afterAll(async () => pg.close());
describe("actual PostgreSQL migrations and integrity (embedded PostgreSQL, not managed Supabase)", () => {
  it("applies every production migration and adds variant/refund columns", async () => {
    const r = await pg.query(
      `select column_name from information_schema.columns where table_name='Payment' and column_name='refundReference'`,
    );
    expect(r.rows).toHaveLength(1);
  });
  it("rejects negative inventory at the database level", async () => {
    await expect(
      pg.exec(`update "Inventory" set quantity=-1 where id='qa-inventory'`),
    ).rejects.toThrow();
    expect(
      (
        await pg.query<{ quantity: number }>(
          `select quantity from "Inventory" where id='qa-inventory'`,
        )
      ).rows[0].quantity,
    ).toBe(1);
  });
  it("rejects duplicate slugs and missing foreign keys", async () => {
    await expect(
      pg.exec(
        `insert into "Category"(id,slug,name,image) values('qa-category-2','qa','Other','image')`,
      ),
    ).rejects.toThrow();
    await expect(
      pg.exec(
        `update "Product" set "categoryId"='missing' where id='qa-product'`,
      ),
    ).rejects.toThrow();
  });
  it("rolls inventory back when another write in the transaction fails", async () => {
    await pg.exec("begin");
    await pg.exec(`update "Inventory" set quantity=0 where id='qa-inventory'`);
    try {
      await pg.exec(
        `insert into "CartItem"(id,"cartId","variantId",quantity)values('bad','missing','qa-variant',1)`,
      );
    } catch {
      await pg.exec("rollback");
    }
    expect(
      (
        await pg.query<{ quantity: number }>(
          `select quantity from "Inventory" where id='qa-inventory'`,
        )
      ).rows[0].quantity,
    ).toBe(1);
  });
  it("does not expose commerce tables to browser database roles", async () => {
    const r = await pg.query<{ allowed: boolean }>(
      `select has_table_privilege('authenticated','"Order"','SELECT') as allowed`,
    );
    expect(r.rows[0].allowed).toBe(false);
    const categories = await pg.query<{
      anonymous: boolean;
      authenticated: boolean;
      rls: boolean;
    }>(
      `select
        has_table_privilege('anon','"_ProductCategories"','SELECT') as anonymous,
        has_table_privilege('authenticated','"_ProductCategories"','SELECT') as authenticated,
        (select relrowsecurity from pg_class where oid='"_ProductCategories"'::regclass) as rls`,
    );
    expect(categories.rows[0]).toEqual({
      anonymous: false,
      authenticated: false,
      rls: true,
    });
  });
  it("uses parameter binding for hostile text", async () => {
    const r = await pg.query(`select * from "Product" where slug=$1`, [
      "' OR 1=1 --",
    ]);
    expect(r.rows).toHaveLength(0);
  });
});
describe("real PostgreSQL Auth policies and owner provisioning", () => {
  it("filters profiles to the authenticated owner", async () => {
    await pg.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);`,
    );
    const r = await pg.query<{ user_id: string }>(
      "select user_id from public.gpm_profiles",
    );
    expect(r.rows).toEqual([
      { user_id: "11111111-1111-4111-8111-111111111111" },
    ]);
  });
  it("denies role escalation and cross-user name changes", async () => {
    await pg.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);`,
    );
    await expect(
      pg.exec(`update public.gpm_profiles set role='ADMIN'`),
    ).rejects.toThrow();
    await pg.exec(
      `update public.gpm_profiles set display_name='Stolen' where user_id='33333333-3333-4333-8333-333333333333'`,
    );
    await pg.exec("reset role");
    expect(
      (
        await pg.query<{ display_name: string }>(
          `select display_name from public.gpm_profiles where user_id='33333333-3333-4333-8333-333333333333'`,
        )
      ).rows[0].display_name,
    ).toBe("Other");
  });
  it("allows only the own display-name update", async () => {
    await pg.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);update public.gpm_profiles set display_name='Updated' where user_id='11111111-1111-4111-8111-111111111111';`,
    );
    expect(
      (
        await pg.query<{ display_name: string }>(
          "select display_name from public.gpm_profiles",
        )
      ).rows[0].display_name,
    ).toBe("Updated");
  });
  it("denies anonymous profile access and private provisioning execution", async () => {
    const r = await pg.query<{ read: boolean; call: boolean }>(
      `select has_table_privilege('anon','public.gpm_profiles','SELECT') as read,has_function_privilege('authenticated','gpm_private.provision_verified_admin()','EXECUTE') as call`,
    );
    expect(r.rows[0]).toEqual({ read: false, call: false });
  });
  it("grants ADMIN only after the configured owner is confirmed", async () => {
    await pg.exec(
      `insert into gpm_private.admin_emails values('owner@example.test');insert into auth.users(id,email)values('22222222-2222-4222-8222-222222222222','owner@example.test');`,
    );
    expect(
      (
        await pg.query(
          `select * from gpm_profiles where user_id='22222222-2222-4222-8222-222222222222'`,
        )
      ).rows,
    ).toHaveLength(0);
    await pg.exec(
      `update auth.users set email_confirmed_at=now() where id='22222222-2222-4222-8222-222222222222'`,
    );
    expect(
      (
        await pg.query<{ role: string }>(
          `select role from gpm_profiles where user_id='22222222-2222-4222-8222-222222222222'`,
        )
      ).rows[0].role,
    ).toBe("ADMIN");
  });
  it("does not treat editable user_metadata as authorization", async () => {
    await pg.exec(
      `insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values('44444444-4444-4444-8444-444444444444','not-owner@example.test',now(),'{"role":"ADMIN"}')`,
    );
    expect(
      (
        await pg.query(
          `select * from gpm_profiles where user_id='44444444-4444-4444-8444-444444444444' and role='ADMIN'`,
        )
      ).rows,
    ).toHaveLength(0);
  });
});
