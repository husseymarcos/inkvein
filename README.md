# Bloodpress

Fast PDF tables and reports, written in [Blood](https://blood-lang.org).

```sh
blood build bloodpress.main --release -o ./bloodpress
./bloodpress sales.csv -o sales.pdf --title "November sales"
```

Column widths, right-aligned figures, text wrapping, page breaks, repeated headers and
page numbers are worked out from the data. It reads UTF-8 and Windows CSV files separated by
commas, semicolons or tabs.

As a library:

```blood
let table = bloodpress.read_csv(data)?
let pdf = bloodpress.render(table, bloodpress.Options { title: "November sales" })
```

## Limits

- Text uses the PDF's built-in Helvetica, which covers Western European languages. Other
  characters print as `?`, and the command says how many.
- Tables only, on A4: no images, custom fonts or colors yet.
- Blood is pre-alpha. Built with 0.0.19.
