#!/usr/bin/env bash
# Simulate a hardware scan on the connected emulator/device, in DataWedge broadcast format.
# Usage: scripts/adb-scan.sh <data> [label-type]   e.g. scripts/adb-scan.sh 4006381333931 LABEL-TYPE-EAN13
set -euo pipefail
DATA="${1:?usage: adb-scan.sh <data> [label-type]}"
LABEL="${2:-LABEL-TYPE-CODE128}"
adb shell am broadcast \
  -a io.afterlead.ops.SCAN \
  -c android.intent.category.DEFAULT \
  --es com.symbol.datawedge.data_string "'${DATA}'" \
  --es com.symbol.datawedge.label_type "${LABEL}"
