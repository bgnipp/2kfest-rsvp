#!/bin/zsh
# Progress + sanity check for the running send. Prints counts, failures, and any send whose
# conversation window title doesn't contain the person's first name.
cd /Users/bryan/workspace/2ksignup/tools/imessage-blast-winter27
running=$(pgrep -f "send-blast.js --send" | head -1)
echo "running: ${running:-no}   sent-log rows: $(($(wc -l < sent-log.tsv) - 1))   failures: $(grep -c applescript_error attempt-log.tsv)"
awk -F'\t' 'NR>1 && $5 ~ /pasted/ { split($2,a," "); f=tolower(a[1]); gsub(/[^a-z]/,"",f); w=tolower($9);
  if ($6!="accepted_by_messages") print "FAIL: " $2 " — " $7;
  else if (w!="messages" && index(w,f)==0 && w !~ /^[+0-9() -]+$/) print "CHECK TITLE: " $2 " → window \"" $9 "\"" }' attempt-log.tsv
tail -2 run-rest.out 2>/dev/null
