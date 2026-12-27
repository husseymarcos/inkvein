# Inkvein

Inkvein turns a CSV file into a printed report. These are the words its code and docs use.

## Language

**Table**:
The CSV as it was read: one **Header** and its **Rows**.

**Header**:
The first record of the file. It is repeated at the top of every page.
_Avoid_: Title row, heading

**Row**:
Any record after the **Header**.
_Avoid_: Record, line

**Slice**:
The part of a **Row** that lands on one page. Most rows are a single slice.
_Avoid_: Fragment, chunk

**Placed line**:
One line of text with its position, font and color, ready to print.
_Avoid_: Text run, span

**Badge**:
A value shown as colored text on a tinted pill. "Pill" is only the shape behind it.
_Avoid_: Tag, chip, label

**Signed column**:
A column whose **Figures** are green above zero and red below.

**Figure**:
A number with only money and number marks around it, such as `$ 1.234,50` or `-3%`.
_Avoid_: Numeric, amount

**Printed text**:
Text converted to the characters the PDF's fonts have: WinAnsi bytes with the
built-in fonts, glyph units with an embedded font.
_Avoid_: Encoded text, WinAnsi text

**Lost character**:
A character the PDF's fonts don't have. It becomes `?` in **Printed text**.
_Avoid_: Unsupported character, replacement
