/**
 * A cell-anchored `blob` on a battlemap is drawn, and covers what it draws (#456).
 *
 * It was accepted, checked clean, drew nothing, and counted as its centre cell
 * in everything that reasons about ground. Both halves are asserted, and
 * asserted against each other: ink and ground read one definition or they drift.
 */
import { parse } from "@chartdown/core";
import { describe, expect, it } from "vitest";
import { renderSource, resolveScene } from "./index";

const map = (...lines: string[]): string =>
  ["map: battlemap", "grid: square 20x14", "scale: 5ft", ...lines].join("\n");

const cellsOf = (line: string): string[] => {
  const scene = resolveScene(parse(map("[terrain]", line)).document, { mode: "gm" });
  const g = scene.features[0]!.geometry;
  return g?.kind === "cells" ? g.cells.map((c) => `${c.x},${c.y}`).sort() : [];
};
const circles = (svg: string): { cx: number; cy: number; r: number; fill: string }[] =>
  [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="([^"]+)"/g)]
    .map((m) => ({ cx: Number(m[1]), cy: Number(m[2]), r: Number(m[3]), fill: m[4]! }));

describe("the ground", () => {
  it.each([[1, 1], [2, 1], [3, 9], [4, 9], [5, 21], [6, 25], [7, 37]])("size=%i covers %i cells", (size, count) => {
    expect(cellsOf(`mud m : blob H7 size=${size}`)).toHaveLength(count);
  });

  it("is a circle, not its bounding square", () => {
    const cells = cellsOf("mud m : blob H7 size=5");
    expect(cells).toContain("6,7"); // two west
    expect(cells).not.toContain("6,5"); // two west and two north
  });

  it("reads a unit the way the ink does", () => {
    expect(cellsOf("mud m : blob H7 size=25ft")).toEqual(cellsOf("mud m : blob H7 size=5"));
  });

  it("stops at the edge of the grid", () => {
    const cells = cellsOf("mud m : blob A1 size=5").map((c) => c.split(",").map(Number));
    expect(cells).toHaveLength(8);
    expect(cells.every(([x, y]) => x! >= 1 && y! >= 1)).toBe(true);
    expect(cellsOf("mud m : blob T14 size=5")).toHaveLength(8);
  });
});

describe("the ink", () => {
  it("is a circle of exactly the declared size, centred on the cell", () => {
    const { svg, diagnostics } = renderSource(map("[terrain]", "mud m : blob H7 size=5"));
    expect(diagnostics).toEqual([]);
    // H7: margin 24, cells of 32.
    expect(circles(svg)).toEqual([{ cx: 24 + 7.5 * 32, cy: 24 + 6.5 * 32, r: 80, fill: "#c8b294" }]);
    expect(svg).not.toContain("clip-path");
  });

  it("paints the centre of every covered cell and of no other", () => {
    for (const size of [1, 2, 3, 4, 5, 6, 7]) {
      const line = `mud m : blob H7 size=${size}`;
      const c = circles(renderSource(map("[terrain]", line)).svg)[0]!;
      const painted: string[] = [];
      for (let x = 1; x <= 20; x++) for (let y = 1; y <= 14; y++) {
        if (Math.hypot(24 + (x - 0.5) * 32 - c.cx, 24 + (y - 0.5) * 32 - c.cy) < c.r) painted.push(`${x},${y}`);
      }
      expect(painted.sort()).toEqual(cellsOf(line));
    }
  });

  it("is hatched when difficult", () => {
    const { svg } = renderSource(map("[terrain]", "mud m : blob H7 size=5 difficult"));
    expect(circles(svg).map((c) => c.fill)).toEqual(["#c8b294", "url(#hatch)"]);
  });

  it("is banded when the theme declares zones (spec 08 §2)", () => {
    const theme = "kind: theme\n[theme]\nmud.edge : fill=#111111 edge=6\nmud.core : fill=#222222\n";
    const [edge, core] = circles(renderSource(map("[terrain]", "mud m : blob H7 size=5"), { theme }).svg);
    expect([edge!.fill, core!.fill]).toEqual(["#111111", "#222222"]);
    expect(core!.r).toBeLessThan(edge!.r);
  });

  it("is clipped to the field when it runs past it", () => {
    const { svg } = renderSource(map("[terrain]", "mud m : blob A1 size=5"));
    const id = /<circle [^>]*clip-path="url\(#([^)]+)\)"/.exec(svg)?.[1];
    expect(id).toBeDefined();
    expect(svg).toContain(`<clipPath id="${id}"`);
  });

  it("carries its name", () => {
    expect(renderSource(map("[terrain]", 'mud m "The Wallow" : blob H7 size=5')).svg).toContain(">The Wallow<");
  });
});

describe("what reasons about ground", () => {
  it("a rock blob blocks sight all round its edge", () => {
    const walls = (line: string): number =>
      resolveScene(parse(map("[terrain]", line)).document, { mode: "gm" }).walls!.losWalls.length;
    expect(walls("earth e : blob H7 size=1")).toBe(4);
    expect(walls("earth e : blob H7 size=5")).toBe(20);
  });

  it("a blob that crosses a room's wall is reported, as an area is", () => {
    const room = ["[structures]", "building hall : J1..M12", "  door : at D1.e"];
    const warned = (shape: string): boolean =>
      renderSource(map("[terrain]", `water w : ${shape}`, ...room)).diagnostics.some((d) => d.message.includes("crossing its wall"));
    expect(warned("area G4..K8")).toBe(true);
    expect(warned("blob I6 size=5")).toBe(true);
    expect(warned("blob E6 size=5")).toBe(false);
  });

  it("a blob of ground over an open courtyard is reported, as an area is", () => {
    const floored = (shape: string): boolean =>
      renderSource([
        "map: battlemap", "grid: square 12x12", "scale: 5ft", "levels: upper ground", "level: ground",
        "[terrain upper]", `grass g : ${shape}`,
        "[structures ground]", "building yard : D4..H8 open", "  door : at A1.w",
      ].join("\n")).diagnostics.some((d) => d.message.includes("floors it over"));
    expect(floored("area D4..H8")).toBe(true);
    expect(floored("blob F6 size=5")).toBe(true);
    expect(floored("blob K11 size=3")).toBe(false);
  });
});

describe("one entity has one size", () => {
  const sizeErrors = (source: string): string[] =>
    renderSource(source).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
  const region = (line: string): string => `map: region\nextent: 1000x800mi\n[terrain]\n${line}\n`;

  it("refuses a second, different size on the line, on any map kind", () => {
    for (const source of [
      map("[terrain]", "mud m : blob H7 size=5 blob K3 size=1"),
      region("forest f : blob (300,300) size=90mi blob (700,300) size=40mi"),
    ]) {
      const errors = sizeErrors(source);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("a line of its own");
    }
  });

  it("draws and counts every blob that shares one", () => {
    for (const line of ["mud m : blob D4 blob P10 size=3", "mud m : blob D4 size=3 blob P10 size=3"]) {
      const { svg, diagnostics } = renderSource(map("[terrain]", line));
      expect(diagnostics).toEqual([]);
      expect(circles(svg).map((c) => c.r)).toEqual([48, 48]);
      expect(cellsOf(line)).toHaveLength(18);
    }
  });
});
