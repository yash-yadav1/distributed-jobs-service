mkdir -p chaos-logs

for seed in $(seq 1 20); do
    if npx tsx scripts/chaos.ts --seed $seed --workers 3 --jobs 30 --kill-until 40 > chaos-logs/seed-$seed.log 2>&1; then
        echo "seed $seed  PASS"
    else
        echo "seed $seed  FAIL  (see chaos-logs/seed-$seed.log)"
    fi
done

echo "total kills: $(grep -h 'KILL ' chaos-logs/*.log | wc -l)"