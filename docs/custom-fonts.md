# Custom fonts and Unicode — scope

Status: implemented. Decisions below were confirmed with the project owner.
Two implementation notes where the build refined the plan: used glyphs are
collected by scanning stored glyph units at render time (not registered
during read), and badge text draws in the regular face in font mode because
cells hold regular-face glyph units. Hot paths pass a slice-shaped
`FontView` rather than the `Font` struct itself: passing `Font` per cell
clones it (measured: 37 s vs 0.2 s on the 800k-empty-cell probe), so glyph
lookup goes through the view and a BMP codepoint cache built at parse time.

## Decisions

- **Font source:** the user supplies a TrueType font file (`--font PATH`).
  Any codepoint the font has prints correctly; missing glyphs become `?`
  and count as lost, exactly as today. No font is bundled.
- **Embedding:** subset to the glyphs the document uses (plus composite
  components), so PDFs stay small.
- **Surfaces:** CLI flag + Blood library in this release. The npm/Wasm
  `PdfDoc` builder keeps Helvetica for now.
- **Default unchanged:** with no `--font`, output is today's Helvetica
  output, byte for byte. The font path is opt-in.

## Problem

Body text can only use the PDF base-14 Helvetica and Helvetica-Bold.
[fonts.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/fonts.blood:3)
holds 1/1000-em widths indexed by WinAnsi byte, and
[text.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/text.blood:58)
maps each codepoint to a WinAnsi byte, drops invisibles, or counts it lost
and prints `?`. Anything outside WinAnsi — Cyrillic, Greek, CJK, emoji —
prints as `?`. The document title already escapes this as metadata
(UTF-16BE hex in [pdf.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/pdf.blood:462)),
but the title printed on page one does not.

## How it works today (constraints on the design)

1. **Conversion happens at read time.** `read_part` in
   [table.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/table.blood:272)
   runs every cell through `TextStyle.push` → `push_printed`, which converts
   UTF-8 (or WinAnsi bytes for non-UTF-8 files) to printed text and
   precomputes each cell's width. Widths are stored packed in the table
   (`widths: Vec<i32>` with `CELL_ESCAPE_BIT`). By render time the original
   codepoints are gone.
2. **Printed text is one byte per character.**
   [text.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/text.blood:6)
   defines `Printed { bytes: [u8] }`; wrapping, measuring, figure detection,
   and signing all index single bytes against the Helvetica tables.
3. **Styles are constants.** `TextStyle { bold, size }` with `HEADER`,
   `BODY`, `TITLE`, `BADGE` constants; `width`/`wrap` pick
   `HELVETICA_BOLD` or `HELVETICA` by the bold flag.
4. **Emission is two fixed Type1 fonts.** Resources `/R 3 0 R` and
   `/B 4 0 R` in [pdf.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/pdf.blood:441);
   `show_raw` writes literal `(...)Tj` strings with parenthesis escaping.
   Pages render in parallel batches over a shared `Layout`.
5. **Name matching survives lost characters via `raws`.** Two column names
   that differ only in characters that print as `?` must still be told apart
   ([table.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/table.blood:149),
   exercised by the CJK test in
   [inkvein_tests.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/inkvein_tests.blood:264)).
   Any font mode must preserve this.
6. **There is no font support in the Blood stdlib or its packages**
   (checked `blood guide std` / `blood guide packages`: `pdf` reads PDFs,
   nothing parses TTF). The TTF parser and subsetter are new code in this
   repo. Deflate is available (`std.compress`, already used for pages).

## Design

### API

- CLI: `--font PATH` (regular face) and `--font-bold PATH` (optional; when
  omitted, bold text uses the regular face). Bad font files fail like a bad
  logo: new `Error.BadFont` in [style.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/style.blood:79),
  message mirroring `BadLogo` in [main.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/main.blood:125).
- Library: because conversion and measuring happen at read time (constraint
  1), the font is a **read-time** input, not a render option like the logo.
  Add a font-aware read alongside the unchanged `read_csv(data)`:
  `read_csv_font(data, font)` where `font` is a parsed
  `Font` built from TTF bytes (`Font.parse(bytes) -> Option<Font>`,
  mirroring `Color.parse`). The parsed regular and bold fonts live on the
  `Table`, which `render` already receives. `lost_characters(t, title)`
  keeps its signature; with a font on the table it counts codepoints the
  font lacks instead of codepoints WinAnsi lacks.
- The CLI reads the font files once, parses them, and reads the CSV with
  them ([main.blood](/home/dev/.t3/worktrees/inkvein/t3-85261788-922a41b91983111c/main.blood:88)
  gains the two flags; usage text updated).

### Internal representation: two modes

Keep the Helvetica path exactly as is (byte-identical default output, no
speed regression risk to the published benchmarks). When a font is present,
use a second representation:

- Text converts codepoint → glyph ID via the font's `cmap`, stored as
  two-byte big-endian units in the same `Bytes` buffer. A glyph ID fits in
  `u16` by definition in TrueType, including astral-plane codepoints.
- Widths come from `hmtx` advances scaled to 1/1000 em
  (`advance * 1000 / unitsPerEm`), per face: header and title text uses
  the bold face's metrics, body text the regular face's — the same split
  `TextStyle.bold` makes today. Badge text is the exception: it takes the
  regular face, since badge cells hold body (regular-face) glyph units.
- Wrapping, measuring, and `longest_line` get stride-2 variants that read
  units instead of bytes. `is_figure`/`sign` keep their present ASCII
  meaning (digits and marks `0-9 . , - + % $ space €`); figures written in
  other scripts print correctly but are not right-aligned or sign-colored
  in v1.

Conversion rules in font mode, sharing today's normalization spirit:

- Tab → space, NBSP → space, zero-width/BOM codepoints dropped, control
  characters dropped except `\n` (mirrors `push_char` and the drop-list in
  `win_ansi`). The WinAnsi-only foldings (minus sign → `-`, curly quotes,
  etc.) do **not** apply: a real font has those glyphs.
- Codepoint with no glyph (cmap miss or `.notdef`): print the `?` glyph if
  the font has one, else `.notdef`; count lost. Cells with any lost
  character still save their raw bytes, so name matching keeps telling
  names apart (constraint 5).
- Non-UTF-8 input is decoded as WinAnsi bytes → codepoints via the reverse
  of today's `win_ansi` table (undefined slots such as 0x81 count as lost),
  so Windows CSVs keep working with a font.

Used glyphs are collected at render time by scanning the stored glyph
units — every cell (header cells in the bold face, body cells in the
regular), the title, the badge names, and the page-number label's digits.
That keeps the parallel read untouched: fonts are read-only inputs there,
and the scan runs once, after planning and before any page is drawn.
`Name.of` becomes font-aware as `name_for(table, text, bold)`; matching
(column names against the header, badge values against body cells) always
converts in the face the matched cells were read with. Badge text itself
draws in the regular face in font mode, because badge cells hold
regular-face glyph units.

### PDF emission

Replace the two Type1 fonts with, per face present:

- A `Type0` font with `Encoding /Identity-H`, descendant `CIDFontType2`,
  `CIDSystemInfo` Adobe/Identity/0, and `DW` plus a `W` widths array
  sliced to the used CIDs.
- `CIDToGIDMap` mapping each CID to its glyph ID in the subset font.
  CIDs are assigned in first-use order; content streams carry CID codes
  as hex strings (`<...>Tj`), which also removes parenthesis escaping.
  The glyph-ID → CID translation happens at emission through a lookup
  table built once after planning, shared read-only by the parallel page
  batches.
- A `ToUnicode` CMap (`bfchar` entries) so text stays searchable and
  copyable: CID → UTF-16BE of the original codepoint. Lost characters
  were printed with the `?` glyph and map to U+003F.
- A `FontDescriptor` with `FontFile2` (the subset, FlateDecode, `Length1`
  set to the uncompressed subset size), bbox/ascent/descent from
  `head`/`hhea` scaled to 1000 em.

Object numbering in `assemble` is currently fixed (fonts at 3 and 4, pages
from 6, logo after pages). Font mode inserts a block of font objects
(Type0, CIDFont, descriptor, font file, CIDToGIDMap, ToUnicode per face)
before the pages, following the logo's existing dynamic-numbering pattern.
When `--font-bold` is omitted, both `/R` and `/B` point at the one face's
objects. `doc.blood` (Wasm) is untouched.

### TTF parsing and subsetting (new `font.blood`)

Parse big-endian tables: offset table, `head` (unitsPerEm, loca format),
`maxp` (numGlyphs), `hhea` (ascent/descent, metric count), `hmtx`
(advances), `cmap` (prefer format 12 for astral coverage, fall back to
format 4; prefer subtables (3,10), then (0,*), then (3,1)), and
`loca`/`glyf` for subsetting.

The subset keeps `.notdef`, every used glyph, and — recursively — the
components of composite glyphs (with component glyph indices rewritten to
subset IDs; simple glyphs copy byte-identical). Emitted tables: `head`,
`maxp` (new glyph count), `hhea` (metric count adjusted), `hmtx`, `loca`,
`glyf`, a minimal `cmap` (format 12) for the used codepoints, and `post`
format 3.0. Checksums are recomputed per the OpenType spec.

Rejected as `BadFont` in v1: CFF-flavored OpenType (`.otf` outlines — would
need `CIDFontType0`), TrueType collections (`.ttc`), and anything that
fails to parse. Variable fonts parse (cmap/hmtx/glyf are still there) but
always render at the default instance; color glyphs (COLR/CPAL) are
ignored since outlines come from `glyf`.

### Files touched

- `font.blood` (new): `Font` parse, metrics, used-set, subset builder.
- `text.blood`: font-mode conversion, stride-2 wrap/measure, font-aware
  `Name.of`.
- `table.blood`: font-aware `read_part`/`read_parts`, `Table` carries the
  fonts and used sets, parallel merge.
- `layout.blood`: plan-time text (title, badges) converts with the table's
  fonts; badge widths use the right face.
- `pdf.blood`: Type0 emission, CID translation in `show_raw`, font objects
  and numbering in `assemble`.
- `style.blood`: `Error.BadFont`.
- `main.blood`: `--font` / `--font-bold`, file reading, usage, error and
  warning wording (today's warning says "built-in fonts").
- `inkvein_tests.blood`: tests below. `wasm.blood`/`doc.blood`: untouched.
- `README.md`: options table + Limits rewrite; `GLOSSARY.md`: printed-text
  definition gains the font case.

## Non-goals (v1)

- **No shaping.** There is no layout engine between codepoints and glyphs:
  no Arabic joining, Indic conjuncts, combining-mark reordering,
  ligatures, or kerning (GSUB/GPOS/kern ignored). Glyphs print in logical
  order in their isolated forms. Correct for most Latin/Cyrillic/Greek/CJK
  text; Arabic and Indic scripts will look wrong in joining/conjuncts.
- **No OTF/CFF, no TTC**, no bundled font, no font downloading.
- **No npm/Wasm support** and no multiple fonts per document.
- **No change to the Helvetica default** rendering or widths: the no-font
  path must stay byte-identical.

## Implementation order

Run `blood check` and `blood test` after each step (per `AGENTS.md`).

1. **TTF parser + metrics** (`font.blood`): parse tables, cmap lookup,
   hmtx widths, `Font.parse` → `Option<Font>`. No behavior change yet;
   unit tests against a synthetic font (see Tests).
2. **Font-mode conversion at read**: codepoint → glyph units in
   `read_part`, used-set recording, parallel merge, `Table` carries fonts,
   font-aware `lost_characters` and `Name.of`. Helvetica path untouched.
3. **Subsetter**: `glyf`/`loca` rewrite with composite components,
   table emission, checksums. Test round-trip: subset of the synthetic
   font parses and maps the same codepoints to the same outlines/widths.
4. **PDF emission**: Type0/CIDFontType2 objects, CIDToGIDMap, ToUnicode,
   hex-string `show_raw` with CID translation, object numbering.
5. **CLI + library surface**: `--font`/`--font-bold`, `Error.BadFont`,
   warning wording, usage. README/GLOSSARY updates.
6. **Verify**: full test suite, npm test (must be unaffected), render a
   CJK + Cyrillic sample and check it in a PDF reader, benchmark font
   mode vs Helvetica mode on the 100k-row table and record both numbers.

## Tests and acceptance

No binary font fixture: tests build a minimal synthetic TTF in code
(format 4 cmap, controlled per-glyph widths, one composite glyph), which
keeps licensing clean and makes expected widths exact.

- Parser: widths scale by `unitsPerEm`; cmap resolves BMP and (format 12)
  astral codepoints; garbage bytes → `BadFont`/`None`.
- Conversion: covered codepoints print with lost = 0; uncovered print the
  `?` glyph with lost counted; two names differing only in lost characters
  still match distinctly (existing CJK-name test, repeated in font mode);
  WinAnsi (non-UTF-8) input decodes to the same codepoints.
- Parallel: `read_parts` with a font gives the same table, lost count, and
  used set as `read_csv_font` (the existing parallel-equivalence pattern).
- Emission: rendered PDF parses (existing `placed`/pdf-pkg test helpers),
  contains a ToUnicode entry for a CJK character mapping back to it, the
  subset font stream is far smaller than the source font, bold text uses
  the bold face's widths, and no-font output is byte-identical to before
  the change.
- Existing 28 tests pass unchanged; `npm/test.mjs` still passes.

## Risks and open questions

- **Composite-glyph rewriting** is the easiest place to corrupt outlines;
  mitigation is the round-trip test in step 3 plus visual checks.
- **Emission-time CID translation** adds a lookup per glyph in the parallel
  draw; if profiling shows it matters, assignment could move to read time
  with a provisional renumbering after parts merge.
- **Reader variance** for Type0 Identity-H fonts is low, but acceptance
  includes opening output in at least one independent reader.
- Open, non-blocking: whether to also accept format 4-only fonts'
  astral characters as lost (yes, by construction); `CapHeight`/`StemV`
  values (use `OS/2` when present, else omit); whether a future release
  unifies the two internal representations (codepoints everywhere) once
  the font mode proves itself — the `raws` mechanism would then be
  deletable, but that refactor is out of scope here.

## Size estimate

Large. The TTF parser and subsetter (steps 1 and 3) are new-format code
with no stdlib help and are roughly half the work; conversion threading
through read/plan is the other half; emission is mechanical by comparison.
Plan in weeks of focused work, not days, with steps 1–2 shippable as
library-internal progress before any user-visible change.


