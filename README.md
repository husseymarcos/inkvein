<p align="center">
  <img src="brand/logo.png" alt="Bloodpress: glossy white press rollers printing a sheet with red table rows" width="160" />
</p>

<h1 align="center">Bloodpress</h1>

<p align="center">
  <strong>Turn a CSV into a good-looking PDF report, fast.</strong><br/>
  Written in <a href="https://blood-lang.org">Blood</a>
</p>

![A sales report with a logo, a red header, green and red figures, and colored status badges](examples/sales.png)

```sh
bloodpress examples/sales.csv -o sales.pdf \
  --title "November sales" \
  --logo brand/logo.png \
  --color "#a80a22" \
  --badge "Status:Active=green,New=blue,At risk=amber,Lost=red" \
  --signed Change
```

Bloodpress works out the rest from the data: column widths, right-aligned figures, text
wrapping, page breaks, repeated headers and page numbers. It reads UTF-8 and Windows CSV files
separated by commas, semicolons or tabs.

## Install

You need [Blood](https://blood-lang.org) 0.0.19.

```sh
git clone https://github.com/husseymarcos/bloodpress
cd bloodpress
blood build bloodpress.main --release -o ./bloodpress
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
| `--landscape` | Turns the page sideways |

A color is a hex code or one of `red`, `green`, `blue`, `amber`, `purple`, `teal`, `pink`,
`gray` and `navy`. Repeat `--badge` and `--signed` for more columns. Use `-` as the file to read
standard input.

## As a library

```sh
blood pkg add github:husseymarcos/bloodpress@v0.1.0 --caps .Scheduler
```

```blood
let table = bloodpress.read_csv(data)?
let pdf = bloodpress.render(table, bloodpress.Options {
    title: "November sales"
    badges: [bloodpress.Badges { column: "Status" }]
})?
```

`render` draws pages in parallel, which is what the `.Scheduler` permission is for. Call it inside
`provide { std.tasks.PoolTasks }`.

## Speed

Whole command, from reading the file to writing the PDF, with an 8-column table:

| Rows | Chrome, HTML to PDF | Hand-written Node script | Bloodpress |
|---|---|---|---|
| 5,000 | 10.9 s, 336 MB | 0.5–0.6 s, 119 MB | **0.04–0.05 s, 8 MB** |
| 100,000 | not run | 7.6–8.6 s, 886 MB | **0.5–0.6 s, 78 MB** |

Measured on a shared 4-core cloud server (Intel Skylake). Chrome ran once, the others three
times. The tables hold the same data but aren't drawn identically. With a logo, badges and signed
figures, Bloodpress took 0.05–0.06 s and 0.7–1.3 s.

## Limits

- Text uses the PDF's built-in Helvetica, which covers Western European languages. Other
  characters print as `?`, and the command tells you how many.
- One table per file, on A4. No custom fonts yet.
- Blood is in early pre-alpha, so expect this to need updates as the language changes.

## License

[MIT](LICENSE)
