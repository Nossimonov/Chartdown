/**
 * An override moves the label of whatever the PARSER resolved it to (#455).
 *
 * #252 made overrides work on the grid renderers, for the references its tests
 * used. Each renderer still found the target by itself, comparing explicit ids
 * and exact names, so a display-name slug (#369) was accepted by `check` and
 * then ignored. Two other routes lost the hint after finding the entity: a
 * feature in several cells is drawn from per-cell copies, and a freestanding
 * barrier never asked.
 *
 * Every case asserts the POSITION and the COUNT. A name left where it was and a
 * name drawn twice both pass a presence check.
 */
import { describe, expect, it } from "vitest";
import { renderSource } from "./index";

const drawn = (svg: string, label: string): string[] =>
  [...svg.matchAll(/<text([^>]*)>([^<]*)</g)]
    .filter((m) => m[2]!.toLowerCase() === label.toLowerCase())
    .map((m) => `${/ x="([\d.]+)"/.exec(m[1]!)?.[1]},${/ y="([\d.]+)"/.exec(m[1]!)?.[1]}`);

describe("battlemap: every kind of thing, by every spelling of its name", () => {
  const kinds: [kind: string, section: string, line: (id: string) => string][] = [
    ["a feature in one cell", "features", (id) => `altar ${id}"Old Name" : H10`],
    ["a feature in several cells", "features", (id) => `altar ${id}"Old Name" : H10 J10 L10`],
    ["a feature across a range", "features", (id) => `table ${id}"Old Name" : H10..J10`],
    ["a zone", "features", (id) => `start ${id}"Old Name" : H10..J12`],
    ["a token", "tokens", (id) => `ogre ${id}"Old Name" : H10`],
    ["a room", "structures", (id) => `building ${id}"Old Name" : H10..J12\n  door : at A1.w`],
    ["a freestanding wall", "structures", (id) => `wall ${id}"Old Name" : H10.n J10.n`],
    ["terrain", "terrain", (id) => `mud ${id}"Old Name" : area H10..J12`],
    ["a course", "terrain", (id) => `road ${id}"Old Name" : path A10 T10`],
  ];
  for (const [kind, section, line] of kinds) {
    for (const [spelling, id, ref] of [["id", "x1 ", "x1"], ["quoted name", "", '"Old Name"'], ["slug", "", "old-name"]] as const) {
      it(`${kind}, by ${spelling}`, () => {
        const { svg, diagnostics } = renderSource(
          `map: battlemap\ngrid: square 20x14\n[${section}]\n${line(id)}\n[labels]\n${ref} : at R2\n`,
        );
        expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        // R2: column 18, row 2, on the shared label baseline.
        expect(drawn(svg, "Old Name")).toEqual(["584,76"]);
      });
    }
  }
});

describe("region: an id or a slug draws the entity's name, once", () => {
  const region = (subject: string, ref: string): string =>
    renderSource(`map: region\nextent: 1000x800mi\n[features]\n${subject} : (500,400)\n[labels]\n${ref} : at (200,200)\n`).svg;

  it.each([
    ["quoted name", 'castle "High Keep"', '"High Keep"'],
    ["slug", 'castle "High Keep"', "high-keep"],
    ["id", 'castle hk "High Keep"', "hk"],
    ["second id", 'castle hk keep2 "High Keep"', "keep2"],
  ])("by %s", (_, subject, ref) => {
    const svg = region(subject, ref);
    expect(drawn(svg, "High Keep")).toEqual(["164,164"]);
    if (!ref.startsWith('"')) expect(drawn(svg, ref)).toEqual([]);
  });
});

describe("hexcrawl: ledger lines, routes and regions", () => {
  const hexcrawl = (...lines: string[]): string =>
    renderSource(["map: hexcrawl", "grid: hex 8x6 pointy odd-row", "[hexes]", 'C3 forest ruin "Old Tower"', ...lines].join("\n")).svg;

  it("a ledger line by slug lands where its quoted name does", () => {
    const quoted = drawn(hexcrawl("[labels]", '"Old Tower" : at F5'), "Old Tower");
    expect(quoted).toHaveLength(1);
    expect(quoted).not.toEqual(drawn(hexcrawl(), "Old Tower"));
    expect(drawn(hexcrawl("[labels]", "old-tower : at F5"), "Old Tower")).toEqual(quoted);
  });

  it.each([
    ["a route", "[routes]", 'road r1 "King Road" : B2 C2 D2', "King Road"],
    ["a region", "[regions]", 'realm r1 "Low March" : B2 C2', "Low March"],
  ])("%s is named once", (_, section, line, name) => {
    expect(drawn(hexcrawl(section, line), name)).toHaveLength(1);
    expect(drawn(hexcrawl(section, line, "[labels]", "r1 : at F5"), name)).toHaveLength(1);
  });
});

describe("an override never prints a hidden name on the players' sheet (spec 01 §6)", () => {
  const maps: Record<string, string> = {
    region: 'map: region\nextent: 1000x800mi\n[features]\nlair "Secret Den" : (500,400) hidden\n[labels]\n"Secret Den" : at (200,200)\n',
    battlemap: 'map: battlemap\ngrid: square 20x14\n[features]\naltar "Secret Den" : H10 hidden\n[labels]\n"Secret Den" : at R2\n',
    hexcrawl: 'map: hexcrawl\ngrid: hex 8x6 pointy odd-row\n[routes]\nroad "Secret Den" : B2 C2 hidden\n[labels]\n"Secret Den" : at F5\n',
  };
  it.each(Object.keys(maps))("%s", (kind) => {
    expect(renderSource(maps[kind]!, { mode: "gm" }).svg).toContain("Secret Den");
    expect(renderSource(maps[kind]!, { mode: "player" }).svg).not.toContain("Secret Den");
  });
});

describe("a fogged hex keeps its name to itself", () => {
  it.each(["unexplored", "seen", "hidden"])("an override on a hex marked %s prints nothing for players", (flag) => {
    for (const ref of ['"Old Tower"', "old-tower"]) {
      const source = `map: hexcrawl\ngrid: hex 8x6 pointy odd-row\n[hexes]\nC3 forest ruin "Old Tower" ${flag}\n[labels]\n${ref} : at E5\n`;
      const at = drawn(renderSource(source, { mode: "gm" }).svg, "Old Tower");
      expect(at).toHaveLength(1);
      expect(drawn(renderSource(source, { mode: "player" }).svg, "Old Tower")).not.toContain(at[0]);
    }
  });
});

describe("a hint that cannot be placed leaves the name where it was, and says so", () => {
  it.each([
    ["a hexcrawl region by side", "map: hexcrawl\ngrid: hex 8x6 pointy odd-row\n[regions]\nrealm k \"Low March\" : B2..D4\n", "k : north"],
    ["a hexcrawl route along itself", "map: hexcrawl\ngrid: hex 8x6 pointy odd-row\n[routes]\nroad k \"Low March\" : B2 C2 D2\n", "k : along k"],
    ["a river by side", "map: region\nextent: 1000x800mi\n[paths]\nriver k \"Low March\" : path (100,100) (900,700)\n", "k : north"],
    ["a river along itself", "map: region\nextent: 1000x800mi\n[paths]\nriver k \"Low March\" : path (100,100) (900,700)\n", "k : along k"],
  ])("%s", (_, source, override) => {
    const count = (svg: string): number => svg.toLowerCase().split(">low march<").length - 1;
    const plain = renderSource(source);
    const hinted = renderSource(`${source}[labels]\n${override}\n`);
    expect(count(plain.svg)).toBe(1);
    expect(count(hinted.svg)).toBe(1);
    expect(hinted.diagnostics.length).toBeGreaterThan(plain.diagnostics.length);
  });
});
