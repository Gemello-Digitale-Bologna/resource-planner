# Microservizio Recommendation

## Indice
- [Panoramica](#panoramica)
  - [Funzionalità](#funzionalità)
  - [Flusso di Lavoro](#flusso-di-lavoro)
- [Componenti Principali](#componenti-principali)
  - [1. FeedbackLoop.js](#1-feedbackloopjs)
  - [2. PrometheusQueryClient.js](#2-prometheusqueryclientjs)
  - [3. CouchDBClient.js](#3-couchdbclientjs)
  - [4. index.js ](#4-indexjs-express-api)
- [Integrazione DigitalHub](#integrazione-digitalhub)
  - [API Endpoints Utilizzati](#api-endpoints-utilizzati)
  - [Autenticazione](#autenticazione)
  - [Gestione Errori](#gestione-errori)
- [Accesso al servizio](#accesso-al-servizio)
- [Deployment](#deployment)
  - [Kubernetes](#kubernetes)
  - [Visualizzare l'Interfaccia CouchDB](#visualizzare-linterfaccia-couchdb)
- [Configurazione](#configurazione)
  - [Token API DigitalHub](#token-api-digitalhub)
  - [Variabili d'Ambiente](#variabili-dambiente)


---

Il microservizio Recommendation è un sistema di monitoraggio e raccolta dati progettato per tracciare l'esecuzione di job (runs) sulla piattaforma DigitalHub. Il servizio interroga periodicamente l'API della piattaforma, recupera informazioni sui run completati e aggiunge metriche di utilizzo delle risorse (CPU e memoria) provenienti da Prometheus, salvando il tutto in un database CouchDB.

### Funzionalità 
- Polling dei progetti e delle run dalla piattaforma DigitalHub
- Raccolta metriche delle risorse effettivamente utilizzate da Prometheus
- Persistenza dati in CouchDB
- API REST per interrogazione dati e scheduling

### Flusso di Lavoro
```
1. Avvio: inizializza DB 
2. Polling Loop (per test impostato ogni 3s):
   ├─ Recupera tutti i progetti
   ├─ Per ogni progetto recupera tutte le run
   ├─ Filtra run completate
   └─ Per ogni run completata:
      ├─ Verifica se già in DB
      ├─ Recupera dettagli completi
      ├─ Query metriche Prometheus
      └─ Salva in CouchDB
```

---


## Componenti Principali


### 1. FeedbackLoop.js
Gestisce il ciclo di polling e raccolta dati dall'API DigitalHub:
- interroga periodicamente progetti e run
- verifica permessi di accesso per ogni progetto
- filtra run completati
- estrazione dettagli e metadati
- coordinamento con Prometheus e CouchDB

**Dati Estratti per Ogni Run:**
- ID, progetto, runtime e task
- Timestamp (inizio, fine, durata)
- Immagine Docker e risorse (requests/limits)
- Input, modello, parametri
- Metriche CPU e memoria (da Prometheus)

#### Metodi Principali
```javascript
fetchProjects()                   // Recupera lista progetti dalla piattaforma
fetchRuns(projectId)              // Recupera tutti i run di un progetto specifico
extractProjectIds(response) 
extractCompletedRuns(response)    // Filtra solo i run completati
getAccessibleProject()            // Verifica permessi e restituisce solo progetti accessibili con run
fetchRunDetails(projectId, runId) // Recupera dettagli completi di un singolo run
extractRunInfo(runDetails)        // Estrae informazioni rilevanti dal run
extractPodName(runDetails)        // Estrae nome pod Kubernetes per query Prometheus
update()                          // Ciclo principale: verifica progetti accessibili e processa run
start()                           // Avvia il polling periodico e inizializza database CouchDB
```


### 2. PrometheusQueryClient.js
Client per query Prometheus e calcolo metriche.

Il PrometheusQueryClient interroga Prometheus utilizzando l'API `/api/v1/query_range` per ottenere serie temporali di dati relativi all'utilizzo di CPU e memoria durante l'esecuzione di un run.

**Parametri Query:**
- **Query PromQL**
- **Start/End**: timestamp di inizio e fine del run
- **Step**: intervallo di campionamento (15 secondi)

#### Metriche CPU
Query PromQL:
```promql
rate(container_cpu_usage_seconds_total{pod=""}[1m])
```

- `container_cpu_usage_seconds_total`: metrica cumulativa dei secondi di CPU utilizzati
- `rate(...[1m])`: calcola il tasso di variazione per minuto, ottenendo l'utilizzo CPU in cores
- `{pod="<podName>"}`: filtra solo il pod specifico del run

Il valore indica quanti core CPU vengono utilizzati in media ogni secondo, esempio:
- `0.75` significa che il container usa il 75% di un core CPU

#### Metriche Memoria
Query PromQL:
```promql
container_memory_working_set_bytes{pod=""}
```
- `container_memory_working_set_bytes`: memoria attivamente utilizzata dal container 
- `{pod="<podName>"}`: filtra solo il pod specifico del run
- **Nessun rate**: è una metrica istantanea, non cumulativa

<!-- **Metriche Raccolte:**
- **CPU**: `rate(container_cpu_usage_seconds_total)` (cores)
- **Memoria**: `container_memory_working_set_bytes` (GB)
- Valori: media e massimo per ogni run -->

#### Metodi Principali
```javascript
getRunMetrics(podName, startTime, endTime)  // Recupera tutte le metriche per un run
getCpuMetrics(podName, startTime, endTime)  // Query metriche CPU
getMemoryMetrics(podName, startTime, endTime) // Query metriche memoria
queryRange(query, start, end)               // Esegue query range su Prometheus
calculateMetrics(data)                      // Calcola media e massimo dai dati
bytesToGB(bytes)                           
```


### 3. CouchDBClient.js
Gestione persistenza dati su CouchDB.
**Struttura Documento:**
```javascript
{
  _id: "run_<runId>",
  type: "completed_run",
  // Metadati run
  id, project, runtime_task, 
  startTime, completionTime, durationSeconds,
  // Risorse
  image, requests, limits, inputs, model,
  // Metriche
  cpu_avg, cpu_max, mem_avg, mem_max,
  createdAt
}
```

**Metodi Principali:**
```javascript
createDatabase()              // Crea il database se non esiste
getDocument()                 // Recupera un documento dal database
runExistsInDB(runId)         // Verifica se un run è già presente nel DB
saveRun(runInfo, metrics)    // Salva un nuovo run con le sue metriche
getAuthHeaders()             // Genera header di autenticazione
```


---

## Integrazione DigitalHub

Il microservizio interroga la piattaforma DigitalHub attraverso 3 endpoint REST.
**Documentazione completa API:** [DigitalHub Core API](https://core.bolognadigitaltwin.it/swagger-ui/index.html?urls.primaryName=Core%20Context%20API%20V1)

### API Endpoints Utilizzati

#### 1. Lista Progetti
```http
GET https://core.bolognadigitaltwin.it/api/v1/projects
Authorization: Bearer <API_TOKEN>
```
Recupera tutti i progetti accessibili. Verranno estratti gli ID dei progetti dalla risposta.

#### 2. Lista Run di un Progetto
```http
GET https://core.bolognadigitaltwin.it/api/v1/-/{projectId}/runs
Authorization: Bearer <API_TOKEN>
```
Recupera tutti i run di un progetto. Filtreremo solo i run con stato `COMPLETED` o che hanno transitato per `COMPLETED`.

#### 3. Dettagli Run
```http
GET https://core.bolognadigitaltwin.it/api/v1/-/{projectId}/runs/{runId}
Authorization: Bearer <API_TOKEN>
```
Recupereremo i dettagli completi del run: timestamp, risorse (CPU/memoria requests/limits), immagine Docker, parametri, input, nome pod Kubernetes.

### Autenticazione

Tutte le richieste richiedono un **Bearer Token JWT**. Per impostare il token vedi la sezione [Configurazione](#configurazione).

**Generazione token:** [Guida PAT DigitalHub](https://scc-digitalhub.github.io/docs/tasks/pat/)

### Gestione Errori
- `401/403`: Token invalido 
- `403` su progetto: Permessi mancanti, non è stato creato da noi, skip progetto

---



## Accesso al servizio

**Nome del servizio:** `cluster-prediction`

### Endpoints disponibili

#### Media Memoria
```http
GET /avg/mem
```

#### Media CPU
```http
GET /avg/cpu
```

### Lista ID dei progetti accessibili
```http
GET /projects/accessible  
```

### Come utilizzare il servizio

#### Dal cluster Kubernetes:
```bash
curl http://cluster-prediction/avg/mem
curl http://cluster-prediction/avg/cpu
curl http://cluster-prediction/projects/accessible
```

#### Da localhost (con port-forward):
```bash
# Abilita il port-forward
kubectl port-forward service/cluster-prediction 8080:80 -n stress-test-unibo

# Poi usa localhost
curl http://localhost:8080/avg/mem
```
---


## Deployment

### Kubernetes

Il servizio viene deployato tramite manifest in `k8s-manifests.yaml`.

```bash
kubectl apply -f k8s-manifests.yaml -n stress-test-unibo
```

#### Componenti Deployati
1. **CouchDB**
   - Port: 5984
   - Storage: emptyDir
   - Replicas: 1 (per test è stata usata solo una replica)


2. **Cluster Prediction Service**
   - Image: `edoardodd/cluster-prediction:latest`
   - Port: 3000
   - Replicas: 1 (per test è stata usata solo una replica)

---

### Visualizzare l'Interfaccia CouchDB

Per accedere all'interfaccia grafica di CouchDB (Fauxton):

1. **Esegui il port forwarding:**
```bash
   kubectl port-forward -n stress-test-unibo service/couchdb 5984:5984
```

2. **Apri il browser e vai a:**
```
   http://localhost:5984/_utils/#
```

3. **Credenziali di accesso:**
   - Username: `admin`
   - Password: `password`

---

## Configurazione

### Token API DigitalHub

Il token API per l'accesso a DigitalHub ha una validità di 1 anno e deve essere aggiornato manualmente nel deployment. Per vedere come generare un Personal Access Token (PAT): [Guida PAT DigitalHub](https://scc-digitalhub.github.io/docs/tasks/pat/).
Si può utilizzare anche il token di accesso generato utilizzato il login mediante la [digitalhub-cli](https://github.com/scc-digitalhub/digitalhub-cli), questo però avrà validità 12h.

#### Setup iniziale del token

Dopo aver generato il token, crealo come Kubernetes Secret:
```bash
kubectl create secret generic cluster-prediction-secrets \
  --from-literal=api-token="your_new_token_here" \
  --namespace=stress-test-unibo
```

Il secret verrà utilizzato nel manifest `k8s-manifests.yaml`:
```yaml
env:
- name: API_TOKEN
  valueFrom:
    secretKeyRef:
      name: cluster-prediction-secrets
      key: api-token
# ... altre variabili d'ambiente
```

#### Aggiornamento del token

**Su Linux/MacOS:**
```bash
kubectl patch secret cluster-prediction-secrets -n stress-test-unibo \
  --type='json' -p='[{"op": "replace", "path": "/data/api-token", "value":"'$(echo -n "your_new_token_here" | base64)'"}]'
```

**Su Windows:**
```powershell
kubectl delete secret cluster-prediction-secrets -n stress-test-unibo
kubectl create secret generic cluster-prediction-secrets --from-literal=api-token="your_new_token_here" --namespace=stress-test-unibo
```

**Riavvia sempre il deployment dopo l'aggiornamento:**
```bash
kubectl rollout restart deployment/cluster-prediction -n stress-test-unibo
```
---

### Variabili d'Ambiente

| Variabile | Descrizione | Default |
|-----------|-------------|---------|
| `PROMETHEUS_URL` | URL di Prometheus | `http://prometheus:9090` |
| `NAMESPACE` | Namespace Kubernetes | `digitalhub-bologna`  |
| `POLLING_INTERVAL_MS` | Intervallo polling (ms) | `3000`  |
| `COUCHDB_URL` | URL di CouchDB | `http://couchdb:5984` |
| `API_TOKEN` | Token JWT per API DigitalHub | **Kubernetes Secret** |
| `USERNAME` | Username CouchDB | `admin`  |
| `PASSWORD` | Password CouchDB | `password`  |
| `DB_NAME` | Nome database | `digitalhub_runs` |
