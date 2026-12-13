import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FLOW_PATH, Logo } from "@/components/Logo";

describe("Logo", () => {
  it("renders the mark and the wordmark under one accessible name", () => {
    render(<Logo height={30} className="text-foreground" />);
    const logo = screen.getByRole("img", { name: "Sisflow" });
    expect(logo).toHaveClass("text-foreground");
    expect(logo.querySelectorAll("svg rect[rx]")).toHaveLength(3);
    expect(logo.querySelector("svg mask path")?.getAttribute("d")).toBe(FLOW_PATH);
    expect(logo).toHaveTextContent("sisflow");
    expect(logo.querySelector("svg")?.getAttribute("height")).toBe("30");
  });

  it("drops the wordmark when only the mark is wanted", () => {
    render(<Logo markOnly />);
    const logo = screen.getByRole("img", { name: "Sisflow" });
    expect(logo.querySelector("svg")).not.toBeNull();
    expect(logo).not.toHaveTextContent("sisflow");
  });

  it("gives each instance its own mask, so two logos on one page both render", () => {
    render(<><Logo /><Logo markOnly /></>);
    const ids = screen.getAllByRole("img", { name: "Sisflow" }).map((logo) => logo.querySelector("mask")?.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("keeps the favicon and the README logo on the same geometry as the component", () => {
    for (const file of ["public/favicon.svg", "../assets/sisflow-logo.svg"]) {
      expect(readFileSync(path.resolve(__dirname, "../..", file), "utf8")).toContain(`d="${FLOW_PATH}"`);
    }
  });
});
