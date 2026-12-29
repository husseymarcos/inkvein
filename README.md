[![BloodPkg](https://bloodpkg.org/badge/husseymarcos/inkvein.svg)](https://bloodpkg.org/pkg/husseymarcos/inkvein/)

<p align="center">
  <img src="brand/logo.png" alt="Inkvein: a white fountain pen nib with a red drop of ink at the tip" width="160" />
</p>

<h1 align="center">Inkvein</h1>

<p align="center">
  <strong>Turn a CSV into a good-looking PDF report, fast.</strong><br/>
  Written in <a href="https://blood-lang.org">Blood</a>
</p>

![A sales report with a logo, a red header, green and red figures, and colored status badges](examples/sales.png)

```sh
inkvein examples/sales.csv -o sales.pdf \
  --title "November sales" \
  --logo brand/logo.png \
  --color "#a80a22" \
  --badge "Status:Active=green,New=blue,At risk=amber,Lost=red" \
  --signed Change
```

Inkvein works out the rest from the data: column widths, right-aligned figures, text
wrapping, page breaks, repeated headers and page numbers. It reads UTF-8 and Windows CSV files
separated by commas, semicolons or tabs. UTF-16 and UTF-32 files with a byte-order mark are
recoded to UTF-8, and stray quotes stay text instead of failing the file. More inputs to try:
[`examples/unicode.csv`](examples/unicode.csv) (characters the built-in fonts cannot show),
[`examples/semicolon.csv`](examples/semicolon.csv) (Excel's separator and decimal commas) and
[`examples/utf16.csv`](examples/utf16.csv).

## Install

**Homebrew (macOS arm64, Linux x86_64/arm64):**

```sh
brew install husseymarcos/tap/inkvein
```

**Shell (Linux x86_64/arm64, macOS arm64):**

```sh
curl -fsSL https://raw.githubusercontent.com/husseymarcos/inkvein/main/install.sh | sh
```

**From source** (requires [Blood](https://blood-lang.org) 0.0.22):

```sh
git clone https://github.com/husseymarcos/inkvein && cd inkvein
blood build --release -o ~/.local/bin/inkvein
```

## Options

| Option | What it does |
|---|---|
| `-o OUT.pdf` | Where to write it. Default: `FILE.csv.pdf` |
| `--title TEXT` | Title on the first page |
| `--logo IMAGE` | PNG, JPEG, WebP, GIF or BMP, at the top right |
| `--color COLOR` | Header color. Stripes and title follow it |
| `--badge COLUMN` | Shows a column as colored pills. Choose colors with `COLUMN:Value=color,...` |
| `--signed COLUMN` | Green figures above zero, red below |
| `--font FONT` | TrueType font to embed (subsetted into the PDF); its characters print as-is |
| `--font-bold FONT` | Bold face of the font. Default: the `--font` file (given alone, it is used for both) |
| `--landscape` | Turns the page sideways |
| `-h`, `--help` | Print usage to stdout and exit 0 |

A color is a hex code or one of `red`, `green`, `blue`, `amber`, `purple`, `teal`, `pink`,
`gray` and `navy` (names ignore case). Repeat `--badge` and `--signed` for more columns. Use `-`
as the file to read standard input, and put `--` before a file whose name starts with `-`
(options after it still work). A column or value name containing `,`, `=` or `:` cannot be
spelled in a `--badge` spec.

Exit status is 0 on success, 1 when the input, logo or font cannot be read or a named column is
missing, and 2 for usage errors such as an unknown flag or a bad `--color`/`--badge` value. CSV
mistakes name their line, such as `inkvein: data.csv has a quote that is never closed, on line 12`.

## As a library

```sh
blood pkg add github:husseymarcos/inkvein@v0.4.0 --caps .Scheduler
```

```blood
let table = inkvein.read_csv(data)?
let pdf = inkvein.render(table, inkvein.Options {
    title: "November sales"
    badges: [inkvein.Badges { column: "Status" }]
})?
```

`inkvein.lost_characters(table, title)` counts the characters that will print as `?`.

With a font, read with `inkvein.read_csv_font(data, font, font_bold)` instead of
`read_csv` (`font_bold` may be empty; bold text then uses the regular face).
The parsed fonts travel with the table, so `render` needs no font option.

`render` draws pages in parallel, which is what the `.Scheduler` permission is for. Call it inside
`provide { std.tasks.PoolTasks }`.

## Speed

Whole command, from reading the file to writing the PDF, with an 8-column table:

| Rows | Chrome, HTML to PDF | Hand-written Node script | Inkvein |
|---|---|---|---|
| 5,000 | 10.9 s, 336 MB | 0.5–0.6 s, 119 MB | **0.02 s, 8 MB** |
| 100,000 | not run | 7.6–8.6 s, 886 MB | **0.2–0.3 s, 70 MB** |

Measured on a shared 4-core cloud server (Intel Skylake). Chrome ran once, the Node
script three times and Inkvein 11 times. Inkvein was timed later, on a similar table. The PDFs
aren't drawn identically. With a logo, badges and signed figures, Inkvein took 0.03–0.04 s and
0.2–0.4 s.

To reproduce the Inkvein side anywhere (your numbers will differ):
[`scripts/bench.sh`](scripts/bench.sh) builds a release binary and times it on generated
5,000- and 100,000-row tables, plain and styled — try `--rows 2000 --runs 3` for a quick smoke
run. `blood bench` measures `read_csv` and `render_doc` in-process
([`benchmarks.blood`](benchmarks.blood)).

## Limits

- Text uses the PDF's built-in Helvetica, which covers Western European languages. Other
  characters print as `?`, and the command tells you how many. Pass `--font FONT` with a
  TrueType font to print them as-is; characters the font lacks still print as `?`. See
  [docs/custom-fonts.md](docs/custom-fonts.md) for how font mode works.
- A file with too many columns to print readably is refused.
- One table per file, on A4.
- Blood is in early pre-alpha, so expect this to need updates as the language changes.

## Development

Requires [Blood](https://blood-lang.org) 0.0.22 (see From source above):

```sh
blood check   # typecheck
blood test    # unit tests, including the stress suite in stress_tests.blood
blood lint    # style advice (main has pre-existing warnings; CI does not gate on it)
scripts/cli-stress.sh            # 63 end-to-end CLI cases (builds a release binary)
scripts/cli-stress.sh --binary ./inkvein   # reuse an existing binary
scripts/bench.sh                 # end-to-end timings (see Speed)
blood bench                      # in-process benchmarks
```

## License

[MIT](LICENSE)
