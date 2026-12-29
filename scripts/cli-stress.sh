#!/bin/sh
# CLI stress tests for inkvein: flags, error paths and malformed inputs.
#
# Each case checks the exit code and a stderr substring (empty means any
# stderr), and PDF cases also check the %PDF- magic. Exit status is 0 only
# when every case passes. With no --binary it builds a release binary into
# a temporary directory.
#
# Usage: scripts/cli-stress.sh [--binary PATH]
set -u

bin=""
while [ $# -gt 0 ]; do
    case "$1" in
        --binary) bin="$2"; shift 2 ;;
        -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
        *) echo "cli-stress.sh: unknown option $1" >&2; exit 2 ;;
    esac
done

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/inkvein-stress.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
cd "$work" || exit 1

if [ -z "$bin" ]; then
    bin="$work/inkvein"
    echo "building release binary -> $bin" >&2
    (cd "$root" && blood build --release -o "$bin") || exit 1
fi

pass=0
fail=0
report() {
    # $1 ok(0/1), $2 description, $3 detail
    if [ "$1" = 0 ]; then
        pass=$((pass + 1))
        printf 'ok   %s\n' "$2"
    else
        fail=$((fail + 1))
        printf 'FAIL %s (%s)\n' "$2" "$3"
    fi
}

# expect <desc> <exit> <stderr-substr> <cmd...>
expect() {
    desc="$1"; want="$2"; substr="$3"; shift 3
    "$@" >stdout.txt 2>stderr.txt
    code=$?
    err=$(cat stderr.txt)
    if [ "$code" != "$want" ]; then
        report 1 "$desc" "exit $code, want $want: $err"
    elif [ -n "$substr" ]; then
        case "$err" in
            *"$substr"*) report 0 "$desc" "" ;;
            *) report 1 "$desc" "stderr lacks [$substr]: $err" ;;
        esac
    else
        report 0 "$desc" ""
    fi
}

# expect_pdf <desc> <pdf-file> <cmd...>: exit 0 and a %PDF- file
expect_pdf() {
    desc="$1"; pdf="$2"; shift 2
    rm -f "$pdf"
    "$@" >stdout.txt 2>stderr.txt
    code=$?
    if [ "$code" != 0 ]; then
        report 1 "$desc" "exit $code: $(cat stderr.txt)"
    elif [ "$(head -c 4 "$pdf" 2>/dev/null)" = "%PDF" ]; then
        report 0 "$desc" ""
    else
        report 1 "$desc" "no PDF at $pdf"
    fi
}

# --- fixtures -------------------------------------------------------------
printf 'a,b\n1,2\n' > ok.csv
printf 'a,b\n"never closed\n' > unclosed.csv
printf 'a,b\n1"x,2\n' > barequote.csv
printf 'a;b\n1,5;2\n' > semi.csv
printf 'a\tb\n1\t2\n' > tab.tsv
printf 'a,b\r\n1,2\r\n' > crlf.csv
printf 'a,b\r1,2\r3,4\r' > cr_only.csv
printf '' > empty.csv
printf '\357\273\277' > bomonly.csv
printf '\n\n\n' > blanks.csv
printf 'a,b\n' > headeronly.csv
printf 'a\n\001\002\1772\n' > controls.csv
printf 'a\n\351\223smart\224\n' > winansi.csv
printf 'h\n\346\274\242\345\255\227\n' > cjk.csv
printf 'a,b\n1,2\n' > ./-x.csv
mkdir adir
# UTF-16LE / UTF-16BE / UTF-32LE encodings of "a,b\n1,2\n"
printf '\377\376a\000,\000b\000\n\0001\000,\0002\000\n\000' > utf16le.csv
printf '\376\377\000a\000,\000b\000\n\0001\000,\0002\000\n' > utf16be.csv
printf '\377\376\000\000a\000\000\000,\000\000\000b\000\000\000\n\000\000\0001\000\000\000,\000\000\0002\000\000\000\n\000\000\000' > utf32le.csv
awk 'BEGIN{print "value"; printf "\""; s=""; for(i=0;i<1000;i++) s=s "x"; for(i=0;i<17000;i++) printf "%s", s; print "\""}' > bigfield.csv
awk 'BEGIN{print "a"; for(i=0;i<66000;i++) printf "%s1", (i ? "," : ""); print ""}' > manyfields.csv
awk 'BEGIN{printf "value"; for(i=1;i<70;i++) printf ",value"; print ""}' > manycols.csv
awk 'BEGIN{print "id,note"; for(i=0;i<3000;i++) print "12345678,abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcd"; print "\"never closed"}' > big_unclosed.csv

# --- argument handling ----------------------------------------------------
expect "no arguments shows usage" 2 "usage: inkvein" "$bin"
expect "unknown flag shows usage" 2 "usage: inkvein" "$bin" --bogus ok.csv
expect "missing file" 1 "could not read nope.csv or write o.pdf" "$bin" nope.csv -o o.pdf
expect "flag without value" 2 "usage: inkvein" "$bin" ok.csv -o
expect "-o alone" 2 "usage: inkvein" "$bin" -o
expect "two input files" 2 "usage: inkvein" "$bin" ok.csv ok.csv
expect "bad color name" 2 "bogus is not a color" "$bin" ok.csv --color bogus -o o.pdf
expect "bad hex color" 2 "is not a color" "$bin" ok.csv --color '#12345' -o o.pdf
expect_pdf "uppercase color name" red.pdf "$bin" ok.csv --color RED -o red.pdf
expect "badge without color pair" 2 "can't read --badge" "$bin" ok.csv --badge 'a:x' -o o.pdf
expect "empty badge spec" 2 "can't read --badge" "$bin" ok.csv --badge '' -o o.pdf
expect "badge with empty column" 2 "can't read --badge" "$bin" ok.csv --badge ':x=red' -o o.pdf
expect "badge with trailing comma" 2 "can't read --badge" "$bin" ok.csv --badge 'a:x=red,' -o o.pdf
expect "badge with extra equals" 2 "can't read --badge" "$bin" ok.csv --badge 'a:x=red=blue' -o o.pdf
expect "signed with empty name" 2 "--signed needs a column name" "$bin" ok.csv --signed '' -o o.pdf
expect "signed with missing column" 1 "has no column named nope" "$bin" ok.csv --signed nope -o o.pdf
expect "directory as input" 1 "could not read adir" "$bin" adir -o o.pdf
expect "output in missing directory" 1 "could not read ok.csv or write nodir/o.pdf" "$bin" ok.csv -o nodir/o.pdf

# --help goes to stdout with exit 0
"$bin" --help >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && grep -q "usage: inkvein" stdout.txt; then
    report 0 "--help prints usage to stdout"
else
    report 1 "--help prints usage to stdout" "exit $code"
fi
"$bin" -h >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && grep -q "usage: inkvein" stdout.txt; then
    report 0 "-h prints usage to stdout"
else
    report 1 "-h prints usage to stdout" "exit $code"
fi

# --- input handling -------------------------------------------------------
expect "unclosed quote names its line" 1 "quote that is never closed, on line 2" "$bin" unclosed.csv -o o.pdf
expect "oversized field names its line" 1 "field that is too large, on line 2" "$bin" bigfield.csv -o o.pdf
expect "too many fields names its line" 1 "row with too many fields, on line 2" "$bin" manyfields.csv -o o.pdf
expect "late mistake in a big file keeps its line" 1 "on line 3002" "$bin" big_unclosed.csv -o o.pdf
expect "too many columns" 1 "too many columns to fit on a page; try --landscape or fewer columns" "$bin" manycols.csv -o o.pdf
"$bin" manycols.csv --landscape -o o.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 1 ] && grep -q "try fewer columns" stderr.txt && ! grep -q -- "--landscape" stderr.txt; then
    report 0 "too many columns in landscape drops the hint"
else
    report 1 "too many columns in landscape drops the hint" "exit $code: $(cat stderr.txt)"
fi
rm -f bad.pdf
"$bin" unclosed.csv -o bad.pdf >/dev/null 2>&1
if [ ! -e bad.pdf ]; then report 0 "no PDF written on a CSV error"; else report 1 "no PDF written on a CSV error" "bad.pdf exists"; fi

expect_pdf "bare quote stays text" bq.pdf "$bin" barequote.csv -o bq.pdf
expect_pdf "CRLF file" crlf.pdf "$bin" crlf.csv -o crlf.pdf
expect_pdf "CR-only file" cr.pdf "$bin" cr_only.csv -o cr.pdf
expect_pdf "semicolon file" semi.pdf "$bin" semi.csv -o semi.pdf
expect_pdf "tab file" tab.pdf "$bin" tab.tsv -o tab.pdf
expect_pdf "empty file" e.pdf "$bin" empty.csv -o e.pdf
expect_pdf "BOM-only file" bom.pdf "$bin" bomonly.csv -o bom.pdf
expect_pdf "blank-lines file" bl.pdf "$bin" blanks.csv -o bl.pdf
expect_pdf "header-only file" h.pdf "$bin" headeronly.csv -o h.pdf
expect_pdf "control bytes" ctl.pdf "$bin" controls.csv -o ctl.pdf
expect_pdf "Windows ANSI bytes" win.pdf "$bin" winansi.csv -o win.pdf
expect_pdf "UTF-16LE file" u16.pdf "$bin" utf16le.csv -o u16.pdf
expect_pdf "UTF-16BE file" u16b.pdf "$bin" utf16be.csv -o u16b.pdf
expect_pdf "UTF-32LE file" u32.pdf "$bin" utf32le.csv -o u32.pdf
expect_pdf "landscape" land.pdf "$bin" ok.csv --landscape -o land.pdf
expect_pdf "signed and badge on one column" sb.pdf "$bin" ok.csv --signed a --badge 'a:1=red' -o sb.pdf
expect_pdf "flag-like title is a title" t.pdf "$bin" ok.csv --title --landscape -o t.pdf

# CJK cell content prints as ? and warns
"$bin" cjk.csv -o cjk.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && grep -q "warning:" stderr.txt && grep -q "printed as ?" stderr.txt; then
    report 0 "lost characters warn"
else
    report 1 "lost characters warn" "exit $code: $(cat stderr.txt)"
fi

# emoji in the title (shell printf builds the UTF-8 bytes)
title=$(printf 'Report \360\237\230\200')
expect_pdf "emoji title" em.pdf "$bin" ok.csv --title "$title" -o em.pdf

# --- logo and font errors -------------------------------------------------
expect "missing logo file" 1 "or nope.png or write" "$bin" ok.csv --logo nope.png -o o.pdf
expect "logo that is not an image" 1 "is not an image it can read" "$bin" ok.csv --logo ok.csv -o o.pdf
expect_pdf "empty logo file means no logo" el.pdf "$bin" ok.csv --logo empty.csv -o el.pdf
expect "missing font file" 1 "could not read nope.ttf" "$bin" ok.csv --font nope.ttf -o o.pdf
expect "font that is not TrueType" 1 "is not a TrueType font it can read" "$bin" ok.csv --font ok.csv -o o.pdf
expect "bad bold font" 1 "is not a TrueType font it can read" "$bin" ok.csv --font-bold ok.csv -o o.pdf

# --- -- terminator, stdin, defaults ---------------------------------------
expect_pdf "dashdash before input" dd.pdf "$bin" -- ok.csv -o dd.pdf
expect "dash file without dashdash" 2 "usage: inkvein" "$bin" -x.csv -o dx.pdf
expect_pdf "dash file after dashdash" dx.pdf "$bin" -- -x.csv -o dx.pdf

printf '' | "$bin" - -o stdin.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && [ "$(head -c 4 stdin.pdf)" = "%PDF" ]; then report 0 "empty stdin"; else report 1 "empty stdin" "exit $code"; fi
printf 'a,b\n1,2\n' | "$bin" - -o stdin.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && grep -q "1 rows" stderr.txt; then report 0 "stdin table"; else report 1 "stdin table" "exit $code: $(cat stderr.txt)"; fi
printf 'a,b\n"oops\n' | "$bin" - -o stdin.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 1 ] && grep -q "standard input has a quote" stderr.txt; then report 0 "stdin error names standard input"; else report 1 "stdin error names standard input" "exit $code: $(cat stderr.txt)"; fi
printf '\377\376a\000,\000b\000\n\0001\000,\0002\000\n\000' | "$bin" - -o stdin16.pdf >stdout.txt 2>stderr.txt; code=$?
if [ "$code" = 0 ] && grep -q "1 rows" stderr.txt; then report 0 "UTF-16 stdin"; else report 1 "UTF-16 stdin" "exit $code: $(cat stderr.txt)"; fi

rm -f def.csv.pdf out.pdf
"$bin" ok.csv >/dev/null 2>&1
if [ -e ok.csv.pdf ]; then report 0 "default output is FILE.csv.pdf"; else report 1 "default output is FILE.csv.pdf" "ok.csv.pdf missing"; fi
printf 'a,b\n1,2\n' | "$bin" - >/dev/null 2>&1
if [ -e out.pdf ]; then report 0 "default stdin output is out.pdf"; else report 1 "default stdin output is out.pdf" "out.pdf missing"; fi

# duplicate -o: last one wins, first is not created
rm -f first.pdf second.pdf
"$bin" ok.csv -o first.pdf -o second.pdf >/dev/null 2>&1; code=$?
if [ "$code" = 0 ] && [ ! -e first.pdf ] && [ -e second.pdf ]; then
    report 0 "duplicate -o keeps the last"
else
    report 1 "duplicate -o keeps the last" "exit $code"
fi

# input overwritten with its own PDF: reads fully before writing
cp ok.csv same.csv
"$bin" same.csv -o same.csv >/dev/null 2>&1; code=$?
if [ "$code" = 0 ] && [ "$(head -c 4 same.csv)" = "%PDF" ]; then
    report 0 "output may overwrite the input"
else
    report 1 "output may overwrite the input" "exit $code"
fi

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
