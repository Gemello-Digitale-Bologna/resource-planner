#!/bin/bash

apt-get update -qq && apt-get install -y iperf3 jq bc curl > /dev/null 2>&1

sleep 20


MY_IP=$(hostname -i)
MY_NODE=$(curl -s "http://prometheus:9090/api/v1/query" \
  --data "query=kube_pod_info" \
  | jq -r '.data.result[] | select(.metric.pod_ip == "'$MY_IP'") | .metric.node')

echo "My IP: $MY_IP"
echo "My node: $MY_NODE"

# Test con server iperf locale
SERVER_IP=$(curl -s "http://prometheus:9090/api/v1/query" \
  --data "query=kube_pod_info" \
  | jq -r '.data.result[] | select(.metric.node == "'$MY_NODE'") | select(.metric.pod | test("^iperf-server-")) | .metric.pod_ip' \
  | head -1)

if [ -n "$SERVER_IP" ]; then
  RESULT_FILE="/tmp/iperf-result-local-$(date +%Y%m%d-%H%M%S).json"
  iperf3 -c $SERVER_IP -p 5201 -t 10 -J --connect-timeout 5000 > $RESULT_FILE 2>/dev/null

  if [ $? -eq 0 ]; then
    # parsing dati
    LOCAL_THROUGHPUT=$(cat $RESULT_FILE | jq -r '.end.sum_received.bits_per_second // 0')
    LOCAL_THROUGHPUT_GBPS=$(echo "scale=3; $LOCAL_THROUGHPUT / 1000000000" | bc -l)
    echo "LOCAL_THROUGHPUT_GBPS: ${LOCAL_THROUGHPUT_GBPS} Gbit/s"
  else
    echo "Test locale fallito"
  fi
else
  echo "Server locale non trovato"
fi

sleep 5

# Test con server iperf su altro nodo
REMOTE_SERVER_IP=$(curl -s "http://prometheus:9090/api/v1/query" \
  --data "query=kube_pod_info" \
  | jq -r '.data.result[] | select(.metric.node != "'$MY_NODE'") | select(.metric.pod | test("^iperf-server-")) | .metric.pod_ip' \
  | head -1)


if [ -n "$REMOTE_SERVER_IP" ]; then
  REMOTE_NODE=$(curl -s "http://prometheus:9090/api/v1/query" \
    --data "query=kube_pod_info" \
    | jq -r '.data.result[] | select(.metric.pod_ip == "'$REMOTE_SERVER_IP'") | .metric.node')
  echo "Server remoto: $REMOTE_SERVER_IP, nodo: $REMOTE_NODE"

  RESULT_FILE="/tmp/iperf-result-remote-$(date +%Y%m%d-%H%M%S).json"
  iperf3 -c $REMOTE_SERVER_IP -p 5201 -t 10 -J --connect-timeout 5000 > $RESULT_FILE 2>/dev/null

  if [ $? -eq 0 ]; then
    # parsing dati
    REMOTE_THROUGHPUT=$(cat $RESULT_FILE | jq -r '.end.sum_received.bits_per_second // 0')
    REMOTE_THROUGHPUT_GBPS=$(echo "scale=3; $REMOTE_THROUGHPUT / 1000000000" | bc -l)
    echo "REMOTE_THROUGHPUT_GBPS: ${REMOTE_THROUGHPUT_GBPS} Gbit/s"
  else
    echo "Test remoto fallito"
  fi
else
  echo "Server remoto non trovato"
fi

# JSON di output
cat > /tmp/iperf-result-$MY_NODE.json << EOF
{
  "node": "$MY_NODE",
  "pod": "$(hostname)",
  "pod_ip": "$MY_IP",
  "timestamp": "$(date -Iseconds)",
  "local_test": {
    "server_ip": "$SERVER_IP",
    "server_node": "$MY_NODE",
    "throughput_bps": $LOCAL_THROUGHPUT,
    "throughput_gbps": $LOCAL_THROUGHPUT_GBPS,
  },
  "remote_test": {
    "server_ip": "$REMOTE_SERVER_IP",
    "server_node": "$REMOTE_NODE",
    "throughput_bps": $REMOTE_THROUGHPUT,
    "throughput_gbps": $REMOTE_THROUGHPUT_GBPS,
  },
  "discovery_method": "prometheus"
}
EOF

echo "Local (same node):  ${LOCAL_THROUGHPUT_GBPS} Gbps"
echo "Remote (diff node): ${REMOTE_THROUGHPUT_GBPS} Gbps"
echo "Results saved to: /tmp/iperf-result-$MY_NODE.json"

# Mostra il JSON finale
cat /tmp/iperf-result-$MY_NODE.json

sleep infinity