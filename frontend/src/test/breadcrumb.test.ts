import { describe, expect, it, vi } from "vitest";
import { locateHub } from "@/components/AppSidebar";

vi.mock("@/lib/api", () => ({ api: {} }));

describe("locateHub", () => {
  it("finds the group and hub of a page, so the breadcrumb follows the sidebar", () => {
    expect(locateHub("/app/board")).toMatchObject({ group: { label: "Planejar" }, item: { title: "Boards" } });
    expect(locateHub("/app/settings/labels")).toMatchObject({ group: { label: "Configurações" }, item: { title: "Labels" } });
  });

  it("prefers the most specific hub", () => {
    expect(locateHub("/app/ai/machines")?.item.title).toBe("Máquinas");
    expect(locateHub("/app/ai")?.item.title).toBe("Runs de IA");
  });

  it("places a page inside a hub under that hub", () => {
    expect(locateHub("/app/tickets/123")?.item.url).toBe("/app/tickets");
  });

  it("returns nothing for pages outside the sidebar", () => {
    expect(locateHub("/app/profile")).toBeUndefined();
  });
});
