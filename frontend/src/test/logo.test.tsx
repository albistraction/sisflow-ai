import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Logo, MARK_PATH } from "@/components/Logo";

describe("Logo", () => {
  it("renders the mark and the wordmark under one accessible name", () => {
    render(<Logo height={30} className="text-foreground" />);
    const logo = screen.getByRole("img", { name: "SisFlow" });
    expect(logo).toHaveClass("text-foreground");
    expect(logo.querySelector("svg path")?.getAttribute("d")).toBe(MARK_PATH);
    expect(logo).toHaveTextContent("SisFlow");
    expect(logo.querySelector("svg")?.getAttribute("height")).toBe("30");
  });

  it("drops the wordmark when only the mark is wanted", () => {
    render(<Logo markOnly />);
    const logo = screen.getByRole("img", { name: "SisFlow" });
    expect(logo.querySelector("svg")).not.toBeNull();
    expect(logo).not.toHaveTextContent("SisFlow");
  });

  it("paints the tile in currentColor and cuts the mark out in the background, so it follows the theme", () => {
    render(<Logo />);
    const svg = screen.getByRole("img", { name: "SisFlow" }).querySelector("svg")!;
    expect(svg.querySelector("rect")?.getAttribute("fill")).toBe("currentColor");
    expect(svg.querySelector("g")?.getAttribute("stroke")).toBe("hsl(var(--background))");
  });

  it("keeps the favicon and the README logo on the same geometry as the component", () => {
    for (const file of ["public/favicon.svg", "../assets/sisflow-logo.svg"]) {
      expect(readFileSync(path.resolve(__dirname, "../..", file), "utf8")).toContain(`d="${MARK_PATH}"`);
    }
  });
});
