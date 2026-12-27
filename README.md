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
separated by commas, semicolons or tabs.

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
| `--font-bold FONT` | Bold face of the font. Default: the `--font` file |
| `--landscape` | Turns the page sideways |

A color is a hex code or one of `red`, `green`, `blue`, `amber`, `purple`, `teal`, `pink`,
`gray` and `navy`. Repeat `--badge` and `--signed` for more columns. Use `-` as the file to read
standard input.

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

## Limits

- Text uses the PDF's built-in Helvetica, which covers Western European languages. Other
  characters print as `?`, and the command tells you how many. Pass `--font FONT` with a
  TrueType font to print them as-is; characters the font lacks still print as `?`.
- A file with too many columns to print readably is refused.
- One table per file, on A4.
- Blood is in early pre-alpha, so expect this to need updates as the language changes.

## License

[MIT](LICENSE)
