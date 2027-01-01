/**
 * The Chartdown AST — the documented shape promised by issue #21.
 * Node kinds mirror the spec: entities (spec 01 §4), placements (spec 02),
 * hex ledger lines (spec 05 §3), vocab entries (spec 04 §2),
 * label overrides (spec 07 §2), and gm attachments (spec 03 §5).
 */

// ---------- placements (spec 02) ----------

export interface Address {
  kind: "address";
  col: string;
  row: number;
}

export interface AddressRange {
  kind: "range";
  from: Address;
  to: Address;
}

export interface Point {
  kind: "point";
  x: number;
  y: number;
}

/**
 * A control on a placed feature's centerline, which may carry the channel's
 * WIDTH there (#190).
 *
 * `size=` gives the mouth and nothing else could vary, so a feature was a
 * ribbon whose width fell monotonically from it. Measured off imagery, Hood
 * Canal runs 2.2, 3.9, 1.3, 5.8 and 1.1 miles across down its own length —
 * a chain of basins joined by narrows, which is what a drowned glacial valley
 * is, and which that ribbon misses by up to 4.04mi against a median width of
 * 1.64. The path was declared data already; this lets the breadth be too.
 */
export interface Control extends Point {
  /** As written, unit and all — `1.5mi`. Absent, it is interpolated. */
  width?: string;
}

export interface PointRange {
  kind: "point-range";
  from: Point;
  to: Point;
}

export type EdgeDir = "n" | "e" | "s" | "w" | "ne" | "nw" | "se" | "sw";

export interface Edge {
  kind: "edge";
  at: Address;
  dir: EdgeDir;
}

export type ShapeKind = "area" | "path" | "blob" | "ridge";

export interface Shape {
  kind: "shape";
  shape: ShapeKind;
  args: Placement[];
  /**
   * `ridge on erebor at (…) (…)` (#142): the shape's points are offsets in the
   * referent's frame, so the WHOLE shape travels when the referent moves.
   *
   * Anchoring only the first point was measured and rejected — it drags one
   * end and leaves the rest, stretching a 60-unit spur to 183. A shape that
   * belongs to a feature needs a frame, not an anchor point, which is the same
   * conclusion spec 02 §7 reached for structure contents.
   */
  frame?: Ref;
  /**
   * The course's last point MEETS ANOTHER COURSE rather than terminating in a
   * cell of its own (ADR 0044, #314).
   *
   * A grid course is drawn from cell centres and then extended to its terminal
   * cells' faces, so a stream running into a pond reaches the pond instead of
   * stopping half a cell short (#145). A joining end has no terminal cell of
   * its own — the cell belongs to the trunk — so extending it pushes the
   * course out the far side, and it was doing exactly that: 16 units past a
   * trunk whose centreline sat at 136.
   *
   * Set by the resolver, which is the only place that still knows the
   * placement said `join`; by drawing time the relation has been rewritten to
   * a plain `path`.
   */
  joinsAtEnd?: boolean;
}

/** A reference to another entity: bare word = id lookup, quoted = display-name lookup (spec 03 §2). */
export interface Ref {
  kind: "ref";
  form: "id" | "name";
  value: string;
}

export interface Endpoint {
  at: Ref | Point;
  point?: Point;
  /**
   * `join <ref>` (#94): the endpoint is the nearest point on the referenced
   * watercourse's finished curve, not a named or literal position. The first
   * endpoint form that resolves to a DERIVED point — and a live one, so moving
   * the trunk moves the confluence instead of silently detaching it.
   */
  join?: boolean;
}

export type Relational =
  | { kind: "relational"; form: "at"; target: Point | Address | AddressRange | Edge }
  | { kind: "relational"; form: "offset-of"; measure: string; compass: string; ref: Ref }
  | { kind: "relational"; form: "side-of"; compass: string; ref: Ref }
  /**
   * `on <ref>` with an optional `at` payload. A point payload is the gridless
   * form (`on coast at (160,470)`). A cell/range/edge payload is interpreted
   * in the REFERENT's frame (spec 02 §7, issue #34): a structure's frame is
   * its footprint grid (NW cell = A1), a path's frame is the document grid
   * (the crossing chooser, spec 06 §6).
   */
  /**
   * `via` carries a placed feature's CENTERLINE (#169): `on shore at (52,50)
   * via (38,78)`. A bite is one straight run without it, and Hood Canal turns
   * hard east at the Great Bend — a single inlet with one mouth and one head,
   * which is not the line-branching `delta`/`fork` spec 05 §4 stages.
   */
  | { kind: "relational"; form: "on"; ref: Ref; point?: Point; at?: Address | AddressRange | Edge; via?: Control[] }
  | { kind: "relational"; form: "edge-of"; compass: string; ref: Ref }
  | { kind: "relational"; form: "near"; target: Ref | Point }
  /**
   * `via` controls a course's SHAPE. It takes a world point or — on a grid — a
   * CELL (#258): a map whose every other position is written `D8` had no way
   * to say "go through here" but a world-unit pair, which is in units the
   * document never uses and which a grid renderer cannot site anyway.
   */
  | { kind: "relational"; form: "from-to"; from: Endpoint; via: (Point | Address)[]; to: Endpoint }
  | { kind: "relational"; form: "along"; ref: Ref; face?: string }
  /**
   * `every <measure> along <ref>` (#140): entities spaced down the referent's
   * course. Unlike `every … in <range>`, which is arithmetic the parser can do
   * itself, this needs geometry that only a renderer has resolved — so it
   * survives parsing as a placement and is expanded where the course is known.
   */
  | { kind: "relational"; form: "every-along"; measure: string; ref: Ref };

export type Placement = Address | AddressRange | Point | PointRange | Edge | Shape | Relational;

// ---------- content nodes ----------

export interface Pair {
  key: string;
  value: string;
}

export type ArchetypeSource = "vocab" | "inferred-shape" | "inferred-section" | "default";

export interface EntityNode {
  kind: "entity";
  section: string;
  typeWord: string | null;
  ids: string[];
  name: string | null;
  /** Resolved through vocabulary (spec 04 §2) or inferred (spec 04 §3). */
  archetype: string;
  archetypeSource: ArchetypeSource;
  placements: Placement[];
  flags: string[];
  pairs: Pair[];
  texts: string[];
  details: DetailNode[];
  gmOnly: boolean;
  /** Resolved level (spec 06 §8): `level=` param > section qualifier > default. */
  level: string;
  line: number;
}

export interface DetailNode {
  kind: "detail";
  typeWord: string | null;
  ids: string[];
  name: string | null;
  placements: Placement[];
  flags: string[];
  pairs: Pair[];
  texts: string[];
  line: number;
}

export interface HexLineNode {
  kind: "hex-line";
  addresses: (Address | AddressRange)[];
  terrain: string;
  contents: string[];
  name: string | null;
  flags: string[];
  pairs: Pair[];
  line: number;
}

export interface VocabEntryNode {
  kind: "vocab-entry";
  word: string;
  /** An archetype name or another vocabulary word (derivation, spec 04 §2). */
  base: string;
  baseIsArchetype: boolean;
  pairs: Pair[];
  flags: string[];
  source: "stdlib" | "library" | "document";
  line: number;
}

export interface GmAttachmentNode {
  kind: "gm-attachment";
  target: Ref;
  texts: string[];
  pairs: Pair[];
  flags: string[];
  line: number;
}

export type LabelHint =
  | { kind: "sprawl"; range: AddressRange | PointRange }
  | { kind: "along"; ref: Ref }
  | { kind: "at"; target: Point | Address }
  | { kind: "side"; compass: string };

export interface LabelOverrideNode {
  kind: "label-override";
  target: Ref;
  /**
   * The line of the entity or ledger line `target` resolved to, or null when it
   * resolved to nothing (#455). Recorded because the parser is the one place
   * that knows every spelling a reference may take: each renderer that looked
   * the target up again accepted fewer of them, and dropped the rest in silence.
   */
  targetLine: number | null;
  hint: LabelHint;
  line: number;
}

export type EntryNode =
  | EntityNode
  | HexLineNode
  | VocabEntryNode
  | GmAttachmentNode
  | LabelOverrideNode;

export interface SectionNode {
  kind: "section";
  name: string;
  /** Level qualifier (spec 01 §3 / spec 06 §8): `[structures upper]`. */
  level: string | null;
  known: boolean;
  entries: EntryNode[];
  line: number;
}

export interface HeaderEntry {
  key: string;
  value: string;
  /** One optional qualifier token before the colon — `light celebdil: daylight` (spec 01 §2). */
  qualifier?: string;
  line: number;
}

export interface GridSpec {
  kind: "square" | "hex";
  cols: number;
  rows: number;
  orientation?: "pointy" | "flat";
  parity?: "odd-row" | "even-row" | "odd-col" | "even-col";
}

export interface DocumentNode {
  kind: "document";
  title: string | null;
  docId: string;
  mapType: string;
  header: HeaderEntry[];
  grid: GridSpec | null;
  /** Declared levels, physical order topmost first (spec 06 §8); empty = single implicit level. */
  levels: string[];
  /** The default level for unqualified content ("" when no levels are declared). */
  defaultLevel: string;
  /**
   * Vocabulary entries brought in by `use:` libraries, in import order (#101).
   * Consumers rebuilding a VocabTable MUST load these between the standard
   * library and the document's own [vocab] entries — that is the shadowing
   * order spec 04 §2 defines, and the chain theme lookups walk.
   */
  importedVocab: VocabEntryNode[];
  sections: SectionNode[];
}
