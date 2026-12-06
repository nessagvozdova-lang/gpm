"use client";
import { productCategories } from "@/lib/product-categories";
import { productText } from "@/lib/product-text";
import { useTranslate, LocalizedForm } from "@/components/localization";

import Link from "next/link";
import { ComplianceAdmin } from "./compliance-admin";
import { HomeTravelEditor } from "./home-travel-editor";
import { AboutPageEditor } from "./about-page-editor";
import { HomeHeroEditor } from "./home-hero-editor";
import { AccountPagePhotoEditor } from "./account-page-photo-editor";
import { CategoryEditor } from "./category-editor";
import { DeliverySettingsEditor } from "./delivery-settings-editor";
import { ProductEditor } from "./product-editor";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Plus,
  Pencil,
  Package,
  BarChart3,
  Users,
  MessageSquare,
  Tag,
  Image as ImageIcon,
  Boxes,
  LayoutGrid,
  ShieldCheck,
  Search,
  Truck,
} from "lucide-react";
import { useStore, useRemote, api } from "./store-provider";
import { Button } from "./ui/button";
import { Panel } from "./shell";
import { Loading, ErrorState } from "./catalog";
import { Field } from "./customer";
import { money } from "@/lib/utils";
import type { Product, Order } from "@/lib/types";
const tabs = [
  ["overview", "Overview", BarChart3],
  ["products", "Products", Package],
  ["orders", "Orders", Boxes],
  ["customers", "Customers", Users],
  ["messages", "Customer care", MessageSquare],
  ["discounts", "Discounts", Tag],
  ["delivery", "Delivery settings", Truck],
  ["banners", "Homepage", ImageIcon],
  ["about", "About us", Pencil],
  ["account-pages", "Sign-in pages", ImageIcon],
  ["inventory", "Inventory", Boxes],
  ["categories", "Categories", LayoutGrid],
  ["legal", "Legal, Privacy & Compliance", ShieldCheck],
] as const;
export function Admin() {
  const tr = useTranslate();
  const s = useStore();
  const { data, error, loading, reload } = useRemote<any>(
    s.user?.role === "ADMIN" ? "admin/overview" : null,
  );
  const [tab, setTab] = useState("overview"),
    [editor, setEditor] = useState<Product | null | undefined>(undefined),
    [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const action = async (path: string, data: unknown, method = "POST") => {
    try {
      const result = await api(path, data, method);
      s.toast(result.message || tr("Saved to your store."));
      reload();
      return true;
    } catch (e) {
      s.toast((e as Error).message);
      return false;
    }
  };
  if (s.user?.role !== "ADMIN")
    return (
      <div className="empty-state">
        <ShieldCheck size={36} />
        <h1>{tr("The GPM studio.")}</h1>
        <p>
          {tr("Sign in with an administrator account to manage your store.")}
        </p>
        <Button asChild>
          <Link href="/account?next=/admin">
            {tr("Administrator sign in")} <ArrowRight size={16} />
          </Link>
        </Button>
        <p className="small muted">
          {tr(
            "Administrator access is assigned by the store owner in Supabase.",
          )}{" "}
        </p>
      </div>
    );
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return null;
  const stageCounts: Record<string, number> = Object.fromEntries(
    data.metrics.stages.map((row: any) => [row.status, row._count.id]),
  );
  const stageTotal = Object.values(stageCounts).reduce((a, b) => a + b, 0);
  const activeOrders: Order[] = data.orders.filter(
    (o: Order) => !["CANCELLED", "REFUNDED"].includes(o.status),
  );
  const paidOrders: Order[] = data.orders.filter(
    (o: Order) => o.payment?.status === "PAID",
  );
  const revenueByCurrency = Object.fromEntries(
    data.metrics.revenue.map((r: any) => [r.currency, r._sum.total || 0]),
  );
  return (
    <div className="admin-layout">
      <aside className="admin-nav">
        <Link href="/admin" className="studio-label">
          {tr("GPM STUDIO")}
          <span>{tr("Store management")}</span>
        </Link>
        {tr(
          tabs.map(([key, title, Icon]) => (
            <button
              key={key}
              aria-label={tr(title)}
              className={key === tab ? "active" : ""}
              onClick={(e) => {
                setTab(key);
                e.currentTarget.scrollIntoView({
                  block: "nearest",
                  inline: "nearest",
                });
              }}
            >
              <Icon size={17} />
              {tr(title)}
              {key === "legal" && data.compliancePending > 0 && (
                <small>{data.compliancePending}</small>
              )}
              {tr(
                key === "messages" &&
                  data.messages.filter((m: any) => !m.resolved).length > 0 && (
                    <small>
                      {tr(data.messages.filter((m: any) => !m.resolved).length)}
                    </small>
                  ),
              )}
            </button>
          )),
        )}
        <Link href="/shop" className="text-link">
          {tr("Visit your store")} <ArrowRight size={16} />
        </Link>
      </aside>
      <section className="admin-main">
        <div className="admin-heading">
          <div>
            <span className="eyebrow">{tr("GPM / STUDIO")}</span>
            <h1>{tr(tabs.find((t) => t[0] === tab)?.[1])}</h1>
          </div>
          <span className="admin-live">
            <span className="stock-dot" />
            {tr("Connected to your database")}{" "}
          </span>
        </div>
        {tr(
          tab === "overview" && (
            <>
              <div className="admin-stats">
                {tr(
                  [
                    [
                      "Collected revenue",
                      Object.entries(revenueByCurrency)
                        .map(([c, v]) => money(v as number, c, tr.locale))
                        .join(" + ") || money(0, "MDL", tr.locale),
                    ],
                    ["Orders", String(data.metrics.orderCount)],
                    ["Customers", String(data.metrics.customerCount)],
                    [
                      "Active pieces",
                      String(
                        data.products.filter((p: Product) => p.active).length,
                      ),
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{tr(label)}</span>
                      <strong>{tr(value)}</strong>
                    </div>
                  )),
                )}
              </div>
              <div className="admin-section-title">
                <h2>{tr("Recent journeys")}</h2>
                <button className="text-link" onClick={() => setTab("orders")}>
                  {tr("All orders")} <ArrowRight size={15} />
                </button>
              </div>
              <OrderTable
                orders={data.orders.slice(0, 7)}
                onSelect={setSelectedOrder}
              />
              <div className="admin-two-col">
                <section>
                  <h2>{tr("Orders by stage")}</h2>
                  {tr(
                    ["PLACED", "PROCESSING", "SHIPPED", "DELIVERED"].map(
                      (status) => (
                        <div className="sales-bar" key={status}>
                          <span>{tr(status.toLowerCase())}</span>
                          <div>
                            <i
                              style={{
                                width: `${Math.max(1, ((stageCounts[status] || 0) / Math.max(1, stageTotal)) * 100)}%`,
                              }}
                            />
                          </div>
                          <strong>
                            {tr(
                              data.orders.filter(
                                (o: Order) => o.status === status,
                              ).length,
                            )}
                          </strong>
                        </div>
                      ),
                    ),
                  )}
                </section>
                <section>
                  <h2>{tr("Inventory to watch")}</h2>
                  {tr(
                    data.inventory
                      .filter((i: any) => i.quantity <= 5)
                      .slice(0, 5)
                      .map((i: any) => (
                        <p key={i.id}>
                          {productText(i.variant.product, tr.locale, "name")} /{" "}
                          {productText(i.variant, tr.locale, "color")}:{" "}
                          {tr(i.quantity)}
                          {tr(" ")}
                          {tr("remaining")}{" "}
                        </p>
                      )),
                  )}
                  {tr(
                    !data.inventory.some((i: any) => i.quantity <= 5) && (
                      <p className="muted">
                        {tr(
                          "Every active piece has room for its next journey.",
                        )}{" "}
                      </p>
                    ),
                  )}
                </section>
              </div>
              <p className="small muted">
                {tr(
                  "Tables show the latest 100 orders and customers. Summary totals cover all records. Collected revenue excludes pending payments, cancellations and refunds.",
                )}{" "}
              </p>
            </>
          ),
        )}
        {tr(
          tab === "products" && (
            <>
              <div className="admin-section-title">
                <p>
                  {tr.count(data.products.length, "pieces")}{" "}
                  {tr("in your collection")}
                </p>
                <Button onClick={() => setEditor(null)}>
                  <Plus size={16} />
                  {tr("Add a piece")}{" "}
                </Button>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{tr("Piece")}</th>
                      <th>{tr("Collection")}</th>
                      <th>{tr("Price")}</th>
                      <th>{tr("Availability")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {tr(
                      data.products.map((p: Product) => (
                        <tr key={p.id}>
                          <td>
                            <strong>{productText(p, tr.locale, "name")}</strong>
                            <small>{tr(p.slug)}</small>
                          </td>
                          <td>
                            {productCategories(p)
                              .map((category) =>
                                productText(category, tr.locale, "name"),
                              )
                              .join(" · ")}
                          </td>
                          <td>{tr(money(p.price, "MDL", tr.locale))}</td>
                          <td>
                            <span className="status-badge">
                              {tr(p.active ? "Published" : "Hidden from store")}
                            </span>
                          </td>
                          <td>
                            <button
                              className="icon-button"
                              aria-label={tr(
                                `Edit ${productText(p, tr.locale, "name")}`,
                              )}
                              onClick={() => setEditor(p)}
                            >
                              <Pencil size={16} />
                            </button>
                            {p.active && (
                              <button
                                className="text-link"
                                onClick={() => {
                                  if (
                                    confirm(
                                      tr(
                                        `Archive ${productText(p, tr.locale, "name")}? Existing orders are preserved.`,
                                      ),
                                    )
                                  )
                                    action(
                                      `admin/products/${p.id}`,
                                      {},
                                      "DELETE",
                                    );
                                }}
                              >
                                {tr("Archive")}{" "}
                              </button>
                            )}
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ),
        )}
        {tr(
          tab === "orders" && (
            <OrderTable orders={data.orders} onSelect={setSelectedOrder} />
          ),
        )}
        {tr(
          tab === "customers" && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{tr("Customer")}</th>
                    <th>{tr("Email")}</th>
                    <th>{tr("Orders")}</th>
                    <th>{tr("Joined")}</th>
                  </tr>
                </thead>
                <tbody>
                  {tr(
                    data.customers.map((u: any) => (
                      <tr key={u.id}>
                        <td>
                          {u.name}
                          <small>{tr(u.role.toLowerCase())}</small>
                        </td>
                        <td>{tr(u.email)}</td>
                        <td>{tr(u._count.orders)}</td>
                        <td>
                          {tr(
                            new Date(u.createdAt).toLocaleDateString(tr.locale),
                          )}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          ),
        )}
        {tr(
          tab === "messages" && (
            <div>
              {tr(
                !data.messages.length && (
                  <p className="muted">
                    {tr(
                      "No messages yet. Customer enquiries will arrive here.",
                    )}{" "}
                  </p>
                ),
              )}
              {tr(
                data.messages.map((m: any) => (
                  <article className="support-message" key={m.id}>
                    <div>
                      <h3>{m.subject}</h3>
                      <span className="status-badge">
                        {tr(m.resolved ? "Resolved" : "Open")}
                      </span>
                    </div>
                    <p className="muted">
                      {m.name} · <a href={`mailto:${m.email}`}>{m.email}</a> ·
                      {tr(" ")}
                      {tr(new Date(m.createdAt).toLocaleString(tr.locale))}
                    </p>
                    <p>{m.message}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        action(
                          `admin/messages/${m.id}`,
                          { resolved: !m.resolved },
                          "PATCH",
                        )
                      }
                    >
                      {tr(m.resolved ? "Reopen" : "Mark resolved")}
                    </Button>
                  </article>
                )),
              )}
            </div>
          ),
        )}
        {tr(
          tab === "inventory" && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{tr("Piece / variant")}</th>
                    <th>{tr("SKU")}</th>
                    <th>{tr("On hand")}</th>
                    <th>{tr("Set stock")}</th>
                  </tr>
                </thead>
                <tbody>
                  {tr(
                    data.inventory.map((i: any) => (
                      <tr key={i.id}>
                        <td>
                          <strong>
                            {productText(i.variant.product, tr.locale, "name")}
                          </strong>
                          <small>
                            {productText(i.variant, tr.locale, "color")} /{" "}
                            {productText(i.variant, tr.locale, "size")}
                          </small>
                        </td>
                        <td>{tr(i.variant.sku)}</td>
                        <td>{tr(i.quantity)}</td>
                        <td>
                          <LocalizedForm
                            className="inline-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              action(
                                "admin/inventory",
                                {
                                  variantId: i.variantId,
                                  quantity: Number(
                                    new FormData(e.currentTarget).get(
                                      "quantity",
                                    ),
                                  ),
                                },
                                "PATCH",
                              );
                            }}
                          >
                            <input
                              aria-label={tr(`Stock for ${i.variant.sku}`)}
                              name="quantity"
                              type="number"
                              min="0"
                              max="100000"
                              defaultValue={i.quantity}
                              required
                            />
                            <Button size="sm" variant="outline">
                              {tr("Save")}{" "}
                            </Button>
                          </LocalizedForm>
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          ),
        )}
        {tr(
          tab === "discounts" && (
            <>
              <LocalizedForm
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  action("admin/discounts", {
                    code: String(f.code).toUpperCase(),
                    percent: Number(f.percent),
                    minimum: Math.round(Number(f.minimum) * 100),
                    maxUses: Number(f.maxUses),
                  });
                }}
              >
                <h2>{tr("A little something extra")}</h2>
                <div className="form-row">
                  <Field label={tr("Code")} name="code" />
                  <Field
                    label={tr("Discount (%)")}
                    name="percent"
                    type="number"
                  />
                </div>
                <div className="form-row">
                  <Field
                    label={tr("Minimum order (MDL)")}
                    name="minimum"
                    type="number"
                    defaultValue="0"
                  />
                  <Field
                    label={tr("Maximum redemptions")}
                    name="maxUses"
                    type="number"
                    defaultValue="100"
                  />
                </div>
                <Button type="submit">{tr("Create discount")}</Button>
              </LocalizedForm>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{tr("Code")}</th>
                      <th>{tr("Discount")}</th>
                      <th>{tr("Redemptions")}</th>
                      <th>{tr("Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tr(
                      data.discounts.map((d: any) => (
                        <tr key={d.id}>
                          <td>{tr(d.code)}</td>
                          <td>{tr(d.percent)}%</td>
                          <td>
                            {tr(d.uses)} / {tr(d.maxUses)}
                          </td>
                          <td>
                            <button
                              className="text-link"
                              onClick={() =>
                                action(
                                  `admin/discounts/${d.id}`,
                                  { active: !d.active },
                                  "PATCH",
                                )
                              }
                            >
                              {tr(d.active ? "Disable" : "Enable")}
                            </button>
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ),
        )}
        {tr(
          tab === "banners" && (
            <>
              <HomeHeroEditor
                value={data.homeHero}
                products={data.products}
                onSaved={reload}
              />
              <HomeTravelEditor
                value={data.homeTravel}
                banner={data.banners.find(
                  (banner: { id: string }) => banner.id === "home",
                )}
                products={data.products}
                categories={data.categories}
                onSaved={reload}
              />
            </>
          ),
        )}
        {tab === "delivery" && <DeliverySettingsEditor />}
        {tab === "about" && (
          <AboutPageEditor
            value={data.aboutPage}
            products={data.products}
            categories={data.categories}
            onSaved={reload}
          />
        )}
        {tab === "account-pages" && (
          <AccountPagePhotoEditor
            value={data.accountPageMedia}
            onSaved={reload}
          />
        )}
        {tab === "categories" && (
          <CategoryEditor categories={data.categories} onSaved={reload} />
        )}
        {tr(tab === "legal" && <ComplianceAdmin />)}
      </section>
      <Panel
        open={editor !== undefined}
        onOpenChange={(v) => {
          if (!v) setEditor(undefined);
        }}
        title={tr(editor ? "Edit the piece" : "A new piece")}
      >
        <ProductEditor
          key={editor?.id || "new"}
          product={editor || null}
          categories={data.categories}
          products={data.products}
          onSave={async (values) => {
            const result = await api(
              editor
                ? `admin/product-editor/${editor.id}`
                : "admin/product-editor",
              values,
              editor ? "PATCH" : "POST",
            );
            s.toast(
              tr(
                result.active
                  ? "Product published."
                  : "Product saved and hidden from the store.",
              ),
            );
            reload();
            setEditor(undefined);
          }}
        />
      </Panel>
      <Panel
        open={!!selectedOrder}
        onOpenChange={(v) => {
          if (!v) setSelectedOrder(null);
        }}
        title={tr(selectedOrder?.number || "Order details")}
      >
        {tr(
          selectedOrder && (
            <>
              <p>
                {selectedOrder.name} · {selectedOrder.email}
              </p>
              <p>
                {selectedOrder.address.line1}, {selectedOrder.address.city}
              </p>
              {tr(
                selectedOrder.items.map((i) => (
                  <div className="total-row" key={i.id}>
                    <span>
                      {tr(i.name)} × {tr(i.quantity)}
                    </span>
                    <strong>
                      {tr(
                        money(
                          i.price * i.quantity,
                          selectedOrder.currency,
                          tr.locale,
                        ),
                      )}
                    </strong>
                  </div>
                )),
              )}
              <div className="total-row">
                <strong>{tr("Total")}</strong>
                <strong>
                  {tr(
                    money(
                      selectedOrder.total,
                      selectedOrder.currency,
                      tr.locale,
                    ),
                  )}
                </strong>
              </div>
              <p>
                {tr("Payment:")} {tr(selectedOrder.payment?.provider)} /
                {tr(" ")}
                {tr(selectedOrder.payment?.status)}
              </p>
              <LocalizedForm
                onSubmit={async (e) => {
                  e.preventDefault();
                  const values = new FormData(e.currentTarget);
                  const f = {
                    ...Object.fromEntries(values),
                    offlineRefundConfirmed:
                      values.get("offlineRefundConfirmed") === "on",
                  };
                  if (
                    await action(`admin/orders/${selectedOrder.id}`, f, "PATCH")
                  )
                    setSelectedOrder(null);
                }}
              >
                <label className="field">
                  {tr("Next status")}{" "}
                  <select name="status" defaultValue={selectedOrder.status}>
                    {tr(
                      [
                        "PLACED",
                        "PROCESSING",
                        "SHIPPED",
                        "DELIVERED",
                        "CANCELLED",
                        "REFUNDED",
                      ].map((status) => (
                        <option key={status} value={status}>
                          {tr(status)}
                        </option>
                      )),
                    )}
                  </select>
                </label>
                <Field
                  name="tracking"
                  label={tr("Tracking reference")}
                  required={false}
                  defaultValue={selectedOrder.tracking || ""}
                />
                {tr(
                  selectedOrder.payment?.provider === "cod" &&
                    selectedOrder.payment.status === "PAID" && (
                      <label className="check-label">
                        <input name="offlineRefundConfirmed" type="checkbox" />
                        {tr(
                          "Cash refund has already been settled with the customer",
                        )}{" "}
                      </label>
                    ),
                )}
                <Button type="submit">{tr("Update order")}</Button>
              </LocalizedForm>
            </>
          ),
        )}
      </Panel>
    </div>
  );
}
function OrderTable({
  orders,
  onSelect,
}: {
  orders: Order[];
  onSelect: (o: Order) => void;
}) {
  const tr = useTranslate();
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{tr("Order")}</th>
            <th>{tr("Customer")}</th>
            <th>{tr("Status")}</th>
            <th>{tr("Amount")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tr(
            orders.map((o) => (
              <tr key={o.id}>
                <td>
                  <strong>{tr(o.number)}</strong>
                  <small>
                    {tr(new Date(o.createdAt).toLocaleDateString(tr.locale))}
                  </small>
                </td>
                <td>
                  {o.name}
                  <small>{tr(o.email)}</small>
                </td>
                <td>
                  <span className="status-badge">
                    {tr(o.status.replaceAll("_", " ").toLowerCase())}
                  </span>
                </td>
                <td>{tr(money(o.total, o.currency, tr.locale))}</td>
                <td>
                  <button className="text-link" onClick={() => onSelect(o)}>
                    {tr("Details")} <ArrowRight size={14} />
                  </button>
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      {tr(
        !orders.length && (
          <div className="empty-state">
            <Package size={30} />
            <p>{tr("The next journey starts with your first order.")}</p>
          </div>
        ),
      )}
    </div>
  );
}
