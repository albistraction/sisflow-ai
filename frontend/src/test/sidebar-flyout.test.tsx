import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";

vi.mock("@/lib/api", () => ({ api: { listProjects: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/hooks/useRole", () => ({
  useRole: () => ({ userRoles: [{ code: "MEMBER", isActive: true }], getHighestRoleLevel: () => 1, loading: false, error: null }),
}));

function renderSidebar(open: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/app"]}>
        <SidebarProvider defaultOpen={open}>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AppSidebar", () => {
  it("opens a group's hubs, with their names, in a panel beside the collapsed bar", async () => {
    renderSidebar(false);
    fireEvent.keyDown(screen.getByTitle("Planejar"), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("Planejar");
    for (const hub of ["Boards", "Backlogs", "Sprints", "Roadmap"]) {
      expect(screen.getByRole("menuitem", { name: hub })).toHaveAttribute("href", expect.stringContaining("/app/"));
    }
  });

  it("still expands the group inline when the bar is open", async () => {
    renderSidebar(true);
    fireEvent.click(screen.getByRole("button", { name: "Planejar" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("link", { name: "Boards" })).toBeInTheDocument();
  });
});
