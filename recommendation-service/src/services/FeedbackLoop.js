const https = require('https');
const PrometheusQueryClient = require('../models/PrometheusQueryClient');
const CouchDBClient = require('../models/CouchDBClient');
require('dotenv').config();

class FeedbackLoop {
    constructor(token, intervalMs) {
        this.token = token;
        this.intervalMs = intervalMs;
        this.intervalId = null;
        this.projectIds = [];
        this.prometheusQueryClient = new PrometheusQueryClient(
            process.env.PROMETHEUS_URL || 'http://prometheus:9090',
            process.env.NAMESPACE || 'digitalhub-bologna'
        );

        this.couchdb = new CouchDBClient(
            process.env.COUCHDB_URL,
            'digitalhub_runs',
            'runs_collection'
        );
    }

    // Elenca tutti i progetti della piattaforma
    async fetchProjects() {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: 'core.bolognadigitaltwin.it',
                port: 443,
                path: '/api/v1/projects',
                method: 'GET',
                headers: {
                'accept': 'application/json;charset=UTF-8',
                'Authorization': `Bearer ${this.token}`
                }
            };

            const req = https.request(options, (res) => {
                let data = '';

                if (res.statusCode === 401 || res.statusCode === 403) {
                    this.logError(`Token non valido o scaduto (HTTP ${res.statusCode})`);
                    resolve({ content: [] });
                    return;
                }

                if (res.statusCode !== 200) {
                    this.logError(`HTTP Status: ${res.statusCode}`);
                    resolve({ content: [] });
                    return;
                }

                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    if (!data || data.trim() === '' || data === '{}') {
                        this.logError('Risposta vuota dall\'API');
                        resolve({ content: [] });
                        return;
                    }

                    try {
                        const jsonData = JSON.parse(data);
                        resolve(jsonData);
                    } catch (error) {
                        this.logError(`Errore parsing JSON: ${error.message}`);
                        this.logError(`Primi 200 caratteri: ${data.substring(0, 200)}`);
                        resolve({ content: [] });
                    }
                });
            });

            req.on('error', (error) => {
                this.logError(`Errore richiesta HTTP: ${error.message}`);
                resolve({ content: [] }); // Non fare reject!
            });

            req.end();
        });
    }

    // Estrai gli ID dai progetti
    extractProjectIds(response) {
        if (!response?.content || !Array.isArray(response.content)) {
        return [];
        }
        return response.content.map(project => project.id);
    }


    // Elenca tutti i run di un progetto
    async fetchRuns(projectId) {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: 'core.bolognadigitaltwin.it',
                port: 443,
                path: `/api/v1/-/${projectId}/runs`,
                method: 'GET',
                headers: {
                    'accept': 'application/json;charset=UTF-8',
                    'Authorization': `Bearer ${this.token}`
                },
                timeout: 30000
            };

            const req = https.request(options, (res) => {
                let data = '';

                // Per i progetti non creati da noi, restituisce 403 - non abbiamo permesso di vedere i run
                if (res.statusCode === 403) {
                    // console.log(`   DEBUG - Progetto ${projectId}: 403 FORBIDDEN`);
                    resolve({ error: 'forbidden', content: [] });
                    return;
                }

                if (res.statusCode !== 200) {
                    // console.log(`   DEBUG - Progetto ${projectId}: HTTP ${res.statusCode}`);
                    this.logError(`HTTP Status per ${projectId}: ${res.statusCode}`);
                }

                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    if (!data || data.trim() === '') {
                        resolve({ content: [] });
                        return;
                    }

                    try {
                        const jsonData = JSON.parse(data);
                        const runCount = jsonData.content ? jsonData.content.length : 0;
                        // console.log(`   DEBUG - Progetto ${projectId}: ${runCount} runs trovate`);
                        resolve(jsonData);
                    } catch (error) {
                        // console.log(`   DEBUG - Progetto ${projectId}: Errore parsing JSON`);
                        this.logError(`Errore parsing JSON per ${projectId}: ${error.message}`);
                        resolve({ content: [] });
                    }
                });
            });

            req.on('timeout', () => {
                req.destroy();
                reject(new Error(`Timeout per ${projectId}`));
            });

            req.on('error', (error) => {
                reject(new Error(`Errore richiesta per ${projectId}: ${error.message}`));
            });

            req.end();
        });
    }


    // Restituisce i progetti accessibili con i relativi run 
    async getAccessibleProjects() {
        try {
            console.log('Verifico progetti accessibili');

            const response = await this.fetchProjects();
            if (!response || !response.content || response.content.length === 0) {
                console.log('Nessun progetto trovato o token non valido');
                return [];
            }

            const allProjectIds = this.extractProjectIds(response);
            console.log(`Trovati ${allProjectIds.length} progetti totali: ${allProjectIds.join(', ')}`);

            const accessibleProjects = [];
            const projectsRuns = {};                        // V dei dati delle runs

            // Verifica l'accesso per ogni progetto provando a fare una richiesta
            for (const projectId of allProjectIds) {
                try {
                    const runsResponse = await this.fetchRuns(projectId);
                                
                    // Se la richiesta non restituisce 403, abbiamo accesso
                    if (runsResponse && !runsResponse.error && runsResponse.content !== undefined) {
                        if (runsResponse.content.length > 0) {
                            accessibleProjects.push(projectId);
                            projectsRuns[projectId] = runsResponse;
                            console.log(`   Accesso confermato per progetto: ${projectId} (${runsResponse.content.length} runs)`);
                        } else {
                            console.log(`   Accesso disponibile per progetto (nessuna run): ${projectId}`);
                        }
                    }
                } catch (error) {
                    console.log(`   Errore nell'accesso, progetto: ${projectId}`);
                    continue;
                }
            }        

            if (accessibleProjects.length > 0) {
                console.log(`Progetti accessibili: ${accessibleProjects.join(', ')}`);
            }
            
            return { 
                projectIds: accessibleProjects, 
                projectsRuns: projectsRuns 
            };
        } catch (error) {
            this.logError(`Errore durante verifica accessibilità dei progetti: ${error.message}`);
            return [];
        }
    }


    // Restituisce ID dei run completati
    extractCompletedRuns(runsResponse) {
    if (!runsResponse?.content || !Array.isArray(runsResponse.content)) {
        return [];
    }

    return runsResponse.content
        .filter(run => {
            const currentState = run.status?.state || run.state || 'N/A';

            if (currentState === 'COMPLETED') {
                return true;
            }

            // caso in cui è stato cancellato manualmente dopo aver terminato
            const transitions = run.status?.transitions || [];
            const hasBeenCompleted = transitions.some(t => t.status === 'COMPLETED');

            return hasBeenCompleted;
        })
        .map(run => run.id);
    }


    // Recupera i dettagli di un singolo run
    async fetchRunDetails(projectId, runId) {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: 'core.bolognadigitaltwin.it',
                port: 443,
                path: `/api/v1/-/${projectId}/runs/${runId}`,
                method: 'GET',
                headers: {
                    'accept': 'application/json;charset=UTF-8',
                    'Authorization': `Bearer ${this.token}`
                },
                timeout: 30000
            };

            const req = https.request(options, (res) => {
                let data = '';

                if (res.statusCode === 403) {
                    resolve(null);
                    return;
                }

                if (res.statusCode !== 200) {
                    this.logError(`HTTP Status per run ${runId}: ${res.statusCode}`);
                    resolve(null);
                    return;
                }

                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    if (!data || data.trim() === '') {
                    resolve(null);
                    return;
                    }

                    try {
                    const jsonData = JSON.parse(data);
                    resolve(jsonData);
                    } catch (error) {
                    this.logError(`Errore parsing dettagli run ${runId}: ${error.message}`);
                    resolve(null);
                    }
                });
            });

            req.on('timeout', () => {
                req.destroy();
                resolve(null);
            });

            req.on('error', (error) => {
                resolve(null);
            });

            req.end();
        });
    }

    // Estrai le informazioni rilevanti dai dettagli del run
    extractRunInfo(runDetails) {
        if (!runDetails) {
            return null;
        }

        const spec = runDetails.spec || {};
        const status = runDetails.status || {};
        const metadata = runDetails.metadata || {};
        const k8s = status.k8s || {};

        // estrazione timestamps
        const transitions = status.transitions || [];
        let startTime = null;
        let completionTime = null;

        const runningTransition = transitions.find(t => t.status === 'BUILT');
        if (runningTransition) {
            startTime = runningTransition.time;
        }

        const completedTransition = transitions.find(t => t.status === 'COMPLETED');
        if (completedTransition) {
            completionTime = completedTransition.time;
        }

        // calcolo durata se abbiamo entrambi i timestamp
        let duration = null;
        if (startTime && completionTime) {
            const start = new Date(startTime);
            const end = new Date(completionTime);
            duration = Math.round((end - start) / 1000); // durata in secondi
        }

        // estrazione image da k8s
        let image = null;
        if (k8s.pods && k8s.pods.length > 0) {
            const pod = k8s.pods[0];
            const containers = pod.spec?.containers || [];

            if (containers.length > 0) {
            const container = containers[0];
            image = container.image || null;
            }
        }

        // estrazione runtime e task da kind
        let runtime_task = null;
        if (runDetails.kind) {
            runtime_task = runDetails.kind || null;
        }

        // estrazione resources da spec
        const resources = spec.resources || {};
        let requests = null;
        let limits = null;

        if (resources.cpu || resources.mem) {
            requests = {
            cpu: resources.cpu?.requests || null,
            memory: resources.mem?.requests || null
            };

            limits = {
            cpu: resources.cpu?.limits || null,
            memory: resources.mem?.limits || null
            };
        }

        // estrazione data input
        let inputs = [];
        if (spec.inputs && Object.keys(spec.inputs).length > 0) {
            inputs = Object.entries(spec.inputs).map(([name, key]) => ({
            name: name,
            key: key
            }));
        }

        // estrazione modello da specificato
        let model = spec.path || null;

        return {
            id: runDetails.id,
            project: runDetails.project,

            // runtime + task
            runtime_task: runDetails.kind || null,

            // timestamps
            startTime: startTime,
            completionTime: completionTime,
            durationSeconds: duration,

            // k8s info
            image: image,
            requests: requests,
            limits: limits,

            // input
            inputs: inputs,

            // model
            model: model,

            // Altre info utili
            task: spec.task || null,
            function: spec.function || null,
            parameters: spec.parameters || null,
            state: status.state || null
        };
    }

    // Estrai il nome del pod dai dettagli del run -> utile per query Prometheus
    extractPodName(runDetails) {
        const k8s = runDetails.status?.k8s;
        if (k8s?.pods && k8s.pods.length > 0) {
            return k8s.pods[0].metadata?.name || null;
        }
        return null;
    }


    async update() {
        try {
            console.log('===============================');

            const result = await this.getAccessibleProjects();               // Ottengo sia gli ID che i dati delle runs    
            this.projectIds = result.projectIds;                            // ID dei progetti accessibili
            const projectsRuns = result.projectsRuns;                       // Run dei progetti accessibili
            
            if (this.projectIds.length === 0) {
                this.logError('Nessun progetto accessibile');
                return [];
            }

            // console.log(`Trovati ${this.projectIds.length} progetti`);
            // console.log(`Progetti: ${this.projectIds.join(', ')}`);

            for (const projectId of this.projectIds) {
                try {
                    const runsResponse = projectsRuns[projectId];
                    const completedRunIds = this.extractCompletedRuns(runsResponse);

                    if (completedRunIds.length > 0) {
                        console.log('-----------------------------')
                        console.log(`  OK - Progetto: ${projectId} - ${completedRunIds.length} runs completati\n`);
                        for (const runId of completedRunIds) {

                            const exists = await this.couchdb.runExistsInDB(runId);
                            if (exists) {
                                console.log(`  Run ${runId} già presente nel DB, skip`);
                                continue;
                            }

                            try {
                                console.log(`  Recupero dettagli run: ${runId}`);

                                const runDetails = await this.fetchRunDetails(projectId, runId);
                                const runInfo = this.extractRunInfo(runDetails);

                                if (runInfo) {
                                    console.log(`        - Inizio: ${runInfo.startTime}`);
                                    console.log(`        - Fine: ${runInfo.completionTime}`);
                                    console.log(`        - Durata: ${runInfo.durationSeconds} secondi`);
                                    console.log(`        - Runtime+task: ${runInfo.runtime_task}`);
                                    console.log(`        - Task: ${runInfo.task}`);
                                    console.log(`        - Function: ${runInfo.function}`);
                                    console.log(`        - Parametri: ${runInfo.parameters ? JSON.stringify(runInfo.parameters) : 'N/A'}`);
                                    console.log(`        - Stato: ${runInfo.state}`);
                                    console.log(`        - Image: ${runInfo.image}`);

                                    if (runInfo.model) {
                                        this.log(`        - Model: ${runInfo.model}`);
                                    }

                                    if (runInfo.requests) {
                                        console.log(`        - Requests: CPU=${runInfo.requests.cpu || 'N/A'}core, Memory=${runInfo.requests.memory || 'N/A'}`);
                                    }

                                    if (runInfo.limits) {
                                        console.log(`        - Limits: CPU=${runInfo.limits.cpu || 'N/A'}core, Memory=${runInfo.limits.memory || 'N/A'}`);
                                    }

                                    if (runInfo.inputs && Object.keys(runInfo.inputs).length > 0) {
                                    console.log(`      Inputs, name - key:`);
                                        runInfo.inputs.forEach(input => {
                                            console.log(`           ${input.name} - ${input.key}`);
                                        });
                                    }

                                    // Recupero metriche da Prometheus
                                    if (runInfo.startTime && runInfo.completionTime) {
                                        const podName = this.extractPodName(runDetails);
                                        console.log('       Recupero metriche Prometheus per pod:', podName);
                                        if (podName) {
                                            const metrics = await this.prometheusQueryClient.getRunMetrics(
                                                podName,
                                                runInfo.startTime,
                                                runInfo.completionTime
                                            );

                                            if (metrics) {
                                                console.log(`        - CPU avg: ${metrics.cpu.avg} cores (max: ${metrics.cpu.max})`);
                                                console.log(`        - Memory avg: ${metrics.memory.avg} GB (max: ${metrics.memory.max})`);

                                                // aggiunta run su CouchDB
                                                const success = await this.couchdb.saveRun(runInfo, metrics);
                                                if (!success) {
                                                    console.log(`       Run ${runInfo.id} non salvata (errore o gia esistente)`);
                                                }
                                            } else {
                                                console.log(`        - Impossibile recuperare metriche per pod ${podName}`);
                                            }
                                        }
                                    }

                                    console.log(`\n`);

                                } else {
                                    console.log(`      Impossibile recuperare dettagli per run ${runId}`);
                                }

                            } catch (error) {
                                this.logError(`     Errore recupero dettagli run ${runId}: ${error.message}`);
                            }
                        }
                    }

                } catch (error) {
                    continue;
                }
            }

        } catch (error) {
            this.logError(`Errore aggiornamento: ${error.message}`);
        }
    }

    async start() {
        if (this.intervalId) {
            console.log('Polling già attivo');
            return;
        }
        await this.couchdb.initializeCouchDB();

        console.log(`Avvio polling (intervallo loop: ${this.intervalMs / 1000} secondi)`);

        this.update();
        this.intervalId = setInterval(() => this.update(), this.intervalMs);
    }

    getProjectIds() {
        return [...this.projectIds];
    }

    logError(message) {
        console.error(`[${new Date().toISOString()}] ${message}`);
    }
}

module.exports = FeedbackLoop;
