#!/bin/sh
# End-to-end benchmark for the inkvein command.
#
# Generates deterministic CSVs (8 columns, like the README table), runs the
# release binary several times per size and reports the median wall time,
# the smallest time, the PDF size and, when GNU time is present, peak RSS.
# Two styles per size: plain, and styled (--title/--color/--badge/--signed,
# --logo) as in the README example.
#
# Usage: scripts/bench.sh [--binary PATH] [--runs N] [--rows "5000 100000"]
#                          [--keep DIR]
# With no --binary it builds a release binary into a temporary directory.
# Library-level benchmarks (read_csv, render_doc) are in benchmarks.blood:
#   blood bench
set -eu

runs=5
rows_list="5000 100000"
bin=""
keep=""
while [ $# -gt 0 ]; do
    case "$1" in
        --binary) bin="$2"; shift 2 ;;
        --runs) runs="$2"; shift 2 ;;
        --rows) rows_list="$2"; shift 2 ;;
        --keep) keep="$2"; shift 2 ;;
        -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
        *) echo "bench.sh: unknown option $1" >&2; exit 2 ;;
    esac
done

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
if [ -n "$keep" ]; then
    work="$keep"
    mkdir -p "$work"
else
    work=$(mktemp -d "${TMPDIR:-/tmp}/inkvein-bench.XXXXXX")
    trap 'rm -rf "$work"' EXIT INT TERM
fi

if [ -z "$bin" ]; then
    bin="$work/inkvein"
    echo "building release binary -> $bin" >&2
    (cd "$root" && blood build --release -o "$bin")
fi

now_ms() {
    if command -v python3 >/dev/null 2>&1; then
        python3 -c 'import time; print(int(time.time() * 1000))'
    else
        s=$(date +%s%N)
        case "$s" in
            *N*) echo $(( $(date +%s) * 1000 )) ;;
            *) echo $(( s / 1000000 )) ;;
        esac
    fi
}

gen_csv() {
    # $1 rows, $2 file. Deterministic: same bytes on every machine.
    awk -v n="$1" '
        BEGIN {
            print "Customer,Region,October,November,Change,QR share,Status,Note"
            for (i = 1; i <= n; i++) {
                status = (i % 4 == 0) ? "Active" : (i % 4 == 1) ? "Lost" : (i % 4 == 2) ? "New" : "At risk"
                change = (i % 5 == 0) ? "-12.5%" : "+3.2%"
                printf "%d,Customer %d,North,$ %d.00,$ %d.50,%s,%d%%,%s,note %d\n", \
                    i, i % 1000, i % 15000, (i * 7) % 15000, change, i % 100, status, i
            }
        }' > "$2"
}

median() {
    printf '%s\n' "$@" | sort -n | awk -v n="$runs" '{ a[NR] = $1 } END { print a[int((n + 1) / 2)] }'
}

peak_rss_kib() {
    # One extra run under GNU time, when present; prints KiB or "n/a".
    if [ -x /usr/bin/time ] && /usr/bin/time -v true 2>&1 | grep -q "Maximum resident"; then
        /usr/bin/time -v "$@" >/dev/null 2>"$work/time.txt" || return 0
        awk '/Maximum resident set size/ { print $6; found = 1 } END { if (!found) print "n/a" }' "$work/time.txt"
    else
        echo "n/a"
    fi
}

printf '%-8s %-8s %-5s %10s %10s %10s %10s\n' "Rows" "Style" "Runs" "Median(s)" "Min(s)" "PDF(KiB)" "Peak(KiB)"
for rows in $rows_list; do
    csv="$work/table-$rows.csv"
    gen_csv "$rows" "$csv"
    for style in plain styled; do
        pdf="$work/out-$rows-$style.pdf"
        case "$style" in
            plain) set -- "$bin" "$csv" -o "$pdf" ;;
            styled) set -- "$bin" "$csv" -o "$pdf" --title "Bench" --logo "$root/brand/logo.png" \
                        --color "#a80a22" --signed Change \
                        --badge "Status:Active=green,New=blue,At risk=amber,Lost=red" ;;
        esac
        "$@" >/dev/null 2>&1
        head -c 4 "$pdf" | grep -q '%PDF' || { echo "bench.sh: $style run did not produce a PDF" >&2; exit 1; }
        times=""
        run=0
        while [ "$run" -lt "$runs" ]; do
            start=$(now_ms)
            "$@" >/dev/null 2>&1
            end=$(now_ms)
            times="$times $((end - start))"
            run=$((run + 1))
        done
        med_ms=$(median $times)
        min_ms=$(printf '%s\n' $times | sort -n | head -1)
        pdf_kib=$(( $(stat -c %s "$pdf" 2>/dev/null || stat -f %z "$pdf") / 1024 ))
        rss=$(peak_rss_kib "$@")
        printf '%-8s %-8s %-5s %10s %10s %10s %10s\n' "$rows" "$style" "$runs" \
            "$(awk -v v="$med_ms" 'BEGIN { printf "%.3f", v / 1000 }')" \
            "$(awk -v v="$min_ms" 'BEGIN { printf "%.3f", v / 1000 }')" "$pdf_kib" "$rss"
    done
done
echo "binary: $bin" >&2
