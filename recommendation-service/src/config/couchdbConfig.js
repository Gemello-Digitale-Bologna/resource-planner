require('dotenv').config();

const dbUsername = process.env.USERNAME;
const dbPassword = process.env.PASSWORD;
const dbName = process.env.DB_NAME;
const url = process.env.COUCHDB_URL.replace("http://", "");
const dbUrl = "http://" + dbUsername + ":" + dbPassword + "@" + url;

module.exports = {
    dbUrl: dbUrl,
    dbName: dbName
}
