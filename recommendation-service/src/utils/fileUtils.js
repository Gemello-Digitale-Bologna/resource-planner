const fs = require('fs');
const path = require("path");

exports.writeFile = (scheduling) => {
    const now = new Date();
    const content = `${now.toISOString()}\n${JSON.stringify(scheduling)}`;

    fs.writeFileSync(path.resolve(__dirname, './scheduling.txt'), content, "utf8");
}

exports.readFile = () => {
    const content = fs.readFileSync(path.resolve(__dirname, './scheduling.txt'), "utf8").split("\n");

    const savedDate = new Date(content[0]);
    const savedArray = JSON.parse(content[1]);

    const now = new Date();
    const diffSeconds = Math.floor((now - savedDate) / 1000);

    for(let i = 0; i < diffSeconds; i++) {
        savedArray.shift()
        savedArray.push(null)
    }

    writeFile(savedArray)
    return savedArray
}
