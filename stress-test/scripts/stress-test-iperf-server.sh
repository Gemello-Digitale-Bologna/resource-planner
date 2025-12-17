#!/bin/bash

echo "iperf3 server starting on node: $NODE_NAME"

# Installa iperf3
apt-get update -qq && apt-get install -y iperf3 > /dev/null 2>&1

echo "Server ready on port 5201"

# Avvia server iperf3
iperf3 -s -p 5201