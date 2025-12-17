const http = require('http');

class CouchDBClient {
    constructor(url, dbName, docId = 'completed_runs_collection') {
        this.baseUrl = url;
        this.dbName = dbName;
        this.docId = docId;
        this.username = process.env.USERNAME || 'admin';
        this.password = process.env.PASSWORD || 'password';
        this.auth = 'Basic ' + Buffer.from(`${this.username}:${this.password}`).toString('base64');
        
        this.maxRetries = 10;
        this.retryDelay = 2000;

        console.log(`CouchDB configurato: ${this.baseUrl}/${this.dbName}`);
    }

    async sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // header Authorization per le richieste
    getAuthHeaders() {
        return {
            'Content-Type': 'application/json',
            'Authorization': this.auth
        };
    }

    // Inizializzazione CouchDB
    async initializeCouchDB() {
        console.log('Inizializzazione CouchDB in corso...');

        //  verifica che CouchDB sia raggiungibile
        const isReachable = await this.checkConnection();
        if (!isReachable) {
            console.error('CouchDB non raggiungibile');
            return false;
        }
        
        // Creazione database di sistema 
        const systemDatabases = ['_users', '_replicator', '_global_changes'];
        for (const dbName of systemDatabases) {
            await this.createSystemDatabaseWithRetry(dbName);
        }

        // Creazione database applicativo
        const appDbCreated = await this.createDatabase();
        if (!appDbCreated) {
            throw new Error('Impossibile creare il database applicativo');
        }

        console.log('Inizializzazione CouchDB completata');
        return appDbCreated;
    }

    // Creazione database di sistema con retry
    async createSystemDatabaseWithRetry(dbName, maxRetries = 10) {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            console.log(`  Tentativo ${attempt}/${maxRetries} per ${dbName}`);
            
            const success = await this.createSystemDatabase(dbName);
            if (success) return true;
            
            if (attempt < maxRetries) {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }
        console.log(`  Impossibile creare ${dbName} dopo ${maxRetries} tentativi`);
        return false;
    }

    async checkConnection(retries = this.maxRetries) {
        for (let attempt = 1; attempt <= retries; attempt++) {
            const isConnected = await this.singleConnectionCheck();
            
            if (isConnected) {
                if (attempt > 1) {
                    console.log(` CouchDB raggiunto al tentativo ${attempt}`);
                }
                return true;
            }
            
            if (attempt < retries) {
                console.log(` Tentativo ${attempt}/${retries} fallito, riprovo tra ${this.retryDelay/1000}s...`);
                await this.sleep(this.retryDelay);
            }
        }
        
        console.error(` CouchDB non raggiungibile dopo ${retries} tentativi`);
        return false;
    }

    async singleConnectionCheck() {
        return new Promise((resolve) => {
            const url = new URL(`${this.baseUrl}/_up`);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'GET',
                timeout: 5000
            };

            const req = http.request(options, (res) => {
                resolve(res.statusCode === 200);
            });

            req.on('timeout', () => {
                req.destroy();
                resolve(false);
            });

            req.on('error', (error) => {
                console.error(`[${new Date().toISOString()}] Errore HTTP:`, {
                    message: error.message,
                    code: error.code,
                    errno: error.errno,
                    syscall: error.syscall,
                    address: error.address,
                    hostname: error.hostname || 'N/A'
                });
                resolve(false); 
            });

            req.end();
        });
    }

    // Creazione database di sistema
    async createSystemDatabase(dbName) {
        return new Promise((resolve) => {
            const url = new URL(`${this.baseUrl}/${dbName}`);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'PUT',
                headers: this.getAuthHeaders(),
                timeout: 10000
            };

            const req = http.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    if (res.statusCode === 201) {
                        console.log(`  Database di sistema ${dbName} creato`);
                    } else if (res.statusCode === 412) {
                        console.log(`  Database di sistema ${dbName} già esistente`);
                    } else {
                        console.log(`  Database ${dbName}: ${res.statusCode}`);
                    }
                    resolve(true);
                });
            });

            req.on('timeout', () => {
                console.log(`  Timeout creazione ${dbName}`);
                req.destroy();
                resolve(false);
            });

            req.on('error', (error) => {
                console.error(`[${new Date().toISOString()}] Errore HTTP:`, {
                    message: error.message,
                    code: error.code,
                    errno: error.errno,
                    syscall: error.syscall,
                    address: error.address,
                    hostname: error.hostname || 'N/A'
                });
                resolve(false); 
            });

            req.end();
        });
    }


    // Creazione database applicativo
    async createDatabase() {
        return new Promise((resolve, reject) => {
            const url = new URL(`${this.baseUrl}/${this.dbName}`);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'PUT',
                headers: this.getAuthHeaders(),
                timeout: 10000
            };

            const req = http.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    if (res.statusCode === 201) {
                        console.log(`Database ${this.dbName} creato con successo`);
                        resolve(true);
                    } else if (res.statusCode === 412) {
                        console.log(`Database ${this.dbName} già esistente`);
                        resolve(true);
                    } else {
                        console.error(`Errore creazione DB: ${res.statusCode} - ${data}`);
                        resolve(false);
                    }
                });
            });

            req.on('timeout', () => {
                console.error('Timeout connessione CouchDB');
                req.destroy();
                reject(new Error('Timeout connessione CouchDB'));
            });

            req.on('error', (error) => {
                console.error(`Errore connessione CouchDB: ${error.message}`);
                resolve(false);
            });

            req.end();
        });
    }

    // recupera il documento delle runs completate
    async getDocument() {
        return new Promise((resolve) => {
            const url = new URL(`${this.baseUrl}/${this.dbName}/${this.docId}`);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'GET',
                headers: this.getAuthHeaders()
            };

            const req = http.request(options, (res) => {
                let data = '';
                
                if (res.statusCode === 404) {
                    resolve({
                        _id: this.docId,
                        type: 'runs_collection',
                        runs: [],
                        lastUpdated: new Date().toISOString(),
                        totalRuns: 0
                    });
                    return;
                }

                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const doc = JSON.parse(data);
                        resolve(doc);
                    } catch (error) {
                        console.error(`Errore parsing documento: ${error.message}`);
                        resolve(null);
                    }
                });
            });

            req.on('error', (error) => {
                console.error(`Errore recupero documento: ${error.message}`);
                resolve(null);
            });

            req.end();
        });
    }

    // verifica se una run esiste già nel DB
    async runExistsInDB(runId) {
        return new Promise((resolve) => {
            const docId = `run_${runId}`;
            const url = new URL(`${this.baseUrl}/${this.dbName}/${docId}`);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'HEAD', 
                headers: this.getAuthHeaders()
            };

            const req = http.request(options, (res) => {
                resolve(res.statusCode === 200);
            });

            req.on('error', () => resolve(false));
            req.end();
        });
    }

    // salvataggio run
    async saveRun(runInfo, metrics) {
        const docId = `run_${runInfo.id}`;
        
        const document = {
            _id: docId,
            type: 'completed_run',
            ...runInfo,
            cpu_avg: metrics?.cpu?.avg || null,
            cpu_max: metrics?.cpu?.max || null,
            mem_avg: metrics?.memory?.avg || null,
            mem_max: metrics?.memory?.max || null,
            createdAt: new Date().toISOString()
        };

        return new Promise((resolve, reject) => {
            const url = new URL(`${this.baseUrl}/${this.dbName}/${docId}`);
            const body = JSON.stringify(document);
            
            const options = {
                hostname: url.hostname,
                port: url.port,
                path: url.pathname,
                method: 'PUT',
                headers: {
                    ...this.getAuthHeaders(),
                    'Content-Length': Buffer.byteLength(body)
                }
            };

            const req = http.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    if (res.statusCode === 201) {
                        console.log(`       Run ${runInfo.id} salvata nel DB`);
                        resolve(true);
                    } else if (res.statusCode === 409) {
                        console.log(`       Run ${runInfo.id} già presente nel DB (conflict)`);
                        resolve(false);
                    } else {
                        console.error(`       Errore salvataggio: ${res.statusCode} - ${data}`);
                        resolve(false);
                    }
                });
            });

            req.on('error', (error) => {
                console.error(`     Errore HTTP: ${error.message}`);
                resolve(false);
            });

            req.write(body);
            req.on('end', () => {
                if (res.statusCode === 201) {
                    console.log(`       Run ${runInfo.id} salvata nel DB`);
                    resolve(true);
                } else if (res.statusCode === 409) {
                    console.log(`       Run ${runInfo.id} già presente nel DB (conflict)`);
                    resolve(false);
                } else {
                    console.error(`       Errore salvataggio: ${res.statusCode}`);
                    resolve(false);
                }
            });
        });
    }
}

module.exports = CouchDBClient;