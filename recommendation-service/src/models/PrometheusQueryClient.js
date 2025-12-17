const axios = require('axios');


class PrometheusQueryClient {
    constructor(prometheusUrl) {
        this.client = axios.create({
            baseURL: prometheusUrl,
            timeout: 30000,
        });
        this.STEP_SECONDS = 15;
    }

    async getRunMetrics(podName, startTime, endTime) {
        try {
            // recuperiamo metriche cpu e memoria
            const [cpuMetrics, memoryMetrics] = await Promise.all([
                this.getCpuMetrics(podName, startTime, endTime),
                this.getMemoryMetrics(podName, startTime, endTime),
            ]);

            // se sono null, ritorna null (run durata troppo poco e prometheus non ha fatto sufficienti campionamenti)
            if (!cpuMetrics || !memoryMetrics) {
                return null;
            }

            return {
                cpu: cpuMetrics || { avg: null, max: null },
                memory: memoryMetrics || { avg: null, max: null },
            };
        } catch (error) {
            console.error(`Errore lettura metriche per pod ${podName}:`, error.message);
            return null;
        }
    }

    async getCpuMetrics(podName, startTime, endTime) {
        try {
            let data = await this.queryRange(
                `rate(container_cpu_usage_seconds_total{pod="${podName}"}[1m])`,
                startTime,
                endTime
            );

            return this.calculateMetrics(data);
        } catch (error) {
            console.error(`Error fetching CPU metrics for pod ${podName}:`, error.message);
            return null;
        }
    }

    async getMemoryMetrics(podName, startTime, endTime) {
        try {
            const data = await this.queryRange(
                `container_memory_working_set_bytes{pod="${podName}"}`,
                startTime,
                endTime
            );

            if (!data || data.result.length === 0) {
                return null;
            }

            const metrics = this.calculateMetrics(data);
            if (!metrics) {
                return null;
            }

            return {
                avg: this.bytesToGB(metrics.avg),
                max: this.bytesToGB(metrics.max),
            };
        } catch (error) {
            console.error(`Error fetching memory metrics for pod ${podName}:`, error.message);
            return null;
        }
    }

    // esegue una query di range su Prometheus
    async queryRange(query, start, end) {
        try {
            const response = await this.client.get('/api/v1/query_range', {
                params: {
                    query,
                    start,
                    end,
                    step: `${this.STEP_SECONDS}s`,
                },
            });

            if (response.data.status !== 'success') {
                console.error(`Prometheus query failed: ${response.data.status}`);
                return null;
            }

            return response.data.data;
        } catch (error) {
            console.error('Prometheus query error:', error.message);
            return null;
        }
    }

    // calcola media e massimo dai dati restituiti da Prometheus
    calculateMetrics(data) {
        const validResults = data.result.filter(         // filtro solo container con nome valido
            (r) =>
                r.metric.container &&
                r.metric.container !== '' &&
                r.metric.container !== 'POD'
        );

        if (validResults.length === 0) {
            return null;
        }

        const allValues = [];
        for (const result of validResults) {
            for (const [, value] of result.values) {
                const numValue = parseFloat(value);
                if (!isNaN(numValue)) {
                    allValues.push(numValue);
                }
            }
        }

        if (allValues.length === 0) {
            return null;
        }

        // calcolo media e massimo
        const sum = allValues.reduce((acc, val) => acc + val, 0);
        const avg = sum / allValues.length;
        const max = Math.max(...allValues);

        return {
            avg: parseFloat(avg.toFixed(6)),
            max: parseFloat(max.toFixed(6)),
        };
    }


    bytesToGB(bytes) {
        return parseFloat((bytes / 1024 / 1024 / 1024).toFixed(2));
    }
}

module.exports = PrometheusQueryClient;
module.exports.PrometheusQueryClient = PrometheusQueryClient;
