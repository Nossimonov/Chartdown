/**
 * `ink` reaches everything drawn in ink, and a zone reads `opacity` (#457).
 *
 * #286 did this for document furniture. Most of the map itself still used the
 * `INK` constant, so a print theme could not have black names or a dark one
 * light names.
 *
 * Asserted as an ABSENCE over a sheet holding every kind of thing, so a new draw
 * site that reaches for the constant fails here without anyone adding a case.
 */
import { describe, expect, it } from "vitest";
import { renderSource } from "./index";

const DEFAULT_INK = "#3d3629";
// Walls carry a default-theme entry of their own, which beats ink by design.
const theme = "kind: theme\nuse: default\n[theme]\nink : fill=#123456\nwall : stroke=#123456\n";

const battlemap = [
  "# Everything", "map: battlemap", "grid: square 20x14", "scale: 5ft",
  "numbers: on", "legend: on", "compass: on", "scale-bar: on",
  "[vocab]", "gate-stone : barrier",
  "[terrain]",
  'mud m "The Mud" : area A1..C3 difficult',
  'road r "The Road" : path A5 T5',
  "[structures]",
  'building hall "The Hall" : E7..J12', "  door : at C1.n",
  'wall w "The Wall" : L8.n M8.n', "gate-stone g : L10.n", "pillar p : N10",
  "[features]",
  'table t "The Table" : F8..G8', 'barrel b "The Barrel" : H9', "stairs s : I11", "wagon v : P12",
  'start z "The Start" : P7..R9',
  "[tokens]", 'ogre o "The Ogre" : D12', 'spy x "The Spy" : B12 hidden',
  "[labels]", 't : at F10', "hall : sprawl E12..J12", 'b : along r', 'note "A Note" : T14', 'note "On the road" : along r',
].join("\n");

const hexcrawl = [
  "# Hexes", "map: hexcrawl", "grid: hex 8x6 pointy odd-row", "legend: on", "numbers: on",
  "[hexes]", 'B2 forest ruin "The Ruin"', "C3 plains dungeon", "D4 hills keep", "E2 plains lair", 'F3 plains town "The Town"',
  "[routes]", 'road r "The Road" : B2 C2 D2',
  "[labels]", '"The Town" : at G5', 'note "A Note" : A1',
].join("\n");

const region = [
  "# Region", "map: region", "extent: 1000x800mi", "legend: on",
  "[terrain]", 'forest f "The Wood" : area (100,100) (300,100) (300,300) (100,300)',
  "[paths]", 'road r "The Road" : path (100,500) (900,500)',
  "[settlements]", 'city c "The City" : (500,400)',
  "[realms]", 'realm k "The Realm" : area (50,50) (950,50) (950,750) (50,750)',
  "[labels]", 'note "A Note" : (700,200)', 'note "On the road" : along r',
].join("\n");

describe("ink is the theme's", () => {
  it.each([["battlemap", battlemap], ["hexcrawl", hexcrawl], ["region", region]])("on a %s, nothing keeps the built-in ink", (_, source) => {
    const plain = renderSource(source, { mode: "gm" });
    expect(plain.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // The control: the constant IS what the default theme draws with.
    expect(plain.svg).toContain(DEFAULT_INK);
    const inked = renderSource(source, { mode: "gm", theme }).svg;
    expect(inked).toContain("#123456");
    expect(inked).not.toContain(DEFAULT_INK);
  });

  it("the difficult hatch is ink, drawn quietly", () => {
    const hatch = (t?: string): string => /<pattern id="hatch".*?<\/pattern>/.exec(renderSource(battlemap, t ? { theme: t } : {}).svg)![0];
    expect(hatch()).toContain(`stroke="${DEFAULT_INK}"`);
    expect(hatch(theme)).toContain('stroke="#123456"');
    expect(hatch(theme)).toContain('opacity="0.34"');
  });
});

describe("a zone's tint reads `opacity`", () => {
  const zone = (entry?: string): string[] => {
    const svg = renderSource(
      "map: battlemap\ngrid: square 8x8\n[features]\nstart z : B2..D4\n",
      entry ? { theme: `kind: theme\n[theme]\n${entry}\n` } : {},
    ).svg;
    return [...svg.matchAll(/<rect x="56" y="56"[^>]*>/g)].map((m) => m[0]);
  };

  it("keeps its default when the theme says nothing", () => {
    expect(zone()[0]).toContain('opacity="0.12"');
  });

  it("takes the theme's value, including none at all", () => {
    expect(zone("start : opacity=0.4")[0]).toContain('opacity="0.4"');
    expect(zone("start : opacity=0")[0]).toContain('opacity="0"');
  });

  it("leaves the outline alone", () => {
    expect(zone("start : opacity=0")[1]).toBe(zone()[1]);
  });

  it("is no longer reported as a declaration that did nothing (#116)", () => {
    const { diagnostics } = renderSource("map: battlemap\ngrid: square 8x8\n[features]\nstart z : B2..D4\n", { theme: "kind: theme\n[theme]\nstart : opacity=0.4\n" });
    expect(diagnostics).toEqual([]);
  });

  it("does not apply a feature's glyph opacity to a trigger drawn as a zone", () => {
    const { svg } = renderSource("map: battlemap\ngrid: square 8x8\n[vocab]\ntrap : feature\n[gm]\ntrap t : B2..D4\n", { mode: "gm", theme: "kind: theme\n[theme]\ntrap : opacity=1\n" });
    expect(/<rect x="56" y="56"[^>]*>/.exec(svg)![0]).toContain('opacity="0.12"');
  });
});
