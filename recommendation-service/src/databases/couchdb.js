const couchdbConfig = require("../config/couchdbConfig")
const dbName = couchdbConfig.dbName;
const dbUrl = couchdbConfig.dbUrl
const nano = require('nano')(dbUrl);
const db = nano.db.use(dbName)

exports.db = db
