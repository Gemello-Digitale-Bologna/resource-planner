const nano = require("../databases/couchdb")
const db = nano.db

exports.memAvg = async (req, res) => {
    try {
        const result = await db.list({ include_docs: true });
        const docs = result.rows.map(row => row.doc.mem_avg);
        let memAvg = 0;
        if(docs.length !== 0) {
            memAvg = docs.reduce((sum, currentValue) => sum+currentValue, 0) / docs.length;
        }
        res.json({ success: true, memAvg: memAvg });
    } catch (err) {
        console.error('Errore recupero dati da CouchDB:', err);
        res.status(500).json({ success: false, error: err.message });
    }
}

exports.cpuAvg = async (req, res) => {
    try {
        const result = await db.list({ include_docs: true });
        const docs = result.rows.map(row => row.doc.cpu_avg);
        let cpuAvg = 0;
        if(docs.length !== 0) {
            cpuAvg = docs.reduce((sum, currentValue) => sum+currentValue, 0) / docs.length;
        }
        res.json({ success: true, cpuAvg: cpuAvg });
    } catch (err) {
        console.error('Errore recupero dati da CouchDB:', err);
        res.status(500).json({ success: false, error: err.message });
    }
}
