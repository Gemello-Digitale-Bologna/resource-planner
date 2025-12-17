#!/bin/bash

# Stress test con stress-ng
# Installa dipendenze
apt-get update > /dev/null 2>&1
apt-get install -y stress-ng bc > /dev/null 2>&1

NODE_NAME=${NODE_NAME:-$(hostname)}
LOGICAL_CPUS=$(nproc)

# Stress test CPU
STRESS_OUTPUT=$(stress-ng --cpu $LOGICAL_CPUS --cpu-load 100 --timeout 60s --metrics-brief 2>&1)

CPU_LINE=$(echo "$STRESS_OUTPUT" | grep "cpu " | grep -E "[0-9]+\.[0-9]+")
REAL_TIME=$(echo "$CPU_LINE" | awk '{print $6}')
USR_TIME=$(echo "$CPU_LINE" | awk '{print $7}')
SYS_TIME=$(echo "$CPU_LINE" | awk '{print $8}')

# Calcolo core effettivamente disponibili
if [ ! -z "$USR_TIME" ] && [ ! -z "$SYS_TIME" ] && [ ! -z "$REAL_TIME" ]; then
    TOTAL_CPU_TIME=$(echo "$USR_TIME + $SYS_TIME" | bc -l)
    EFFECTIVE_CPUS=$(echo "scale=2; $TOTAL_CPU_TIME / $REAL_TIME" | bc -l)
else
    EFFECTIVE_CPUS="0.00"
fi

if [ -z "$EFFECTIVE_CPUS" ]; then
    EFFECTIVE_CPUS="0.00"
fi

# Crea JSON di output
OUTPUT_FILE="/tmp/cpu-result-$NODE_NAME.json"
cat > $OUTPUT_FILE << EOF
{
  "node_name": "$NODE_NAME",
  "timestamp": "$(date -Iseconds)",
  "logical_cpus": $LOGICAL_CPUS,
  "effective_cpus": $EFFECTIVE_CPUS
}
EOF

echo "Node: $NODE_NAME - Effective CPUs: $EFFECTIVE_CPUS"
cat $OUTPUT_FILE

