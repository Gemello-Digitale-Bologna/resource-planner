const fileUtils = require("../utils/fileUtils")
const fs = require('fs');
const path = require("path");

class Recommender {
    constructor(N, scheduling) {
        this.N = N
        this.scheduling = scheduling;
        // for (let i = 3; i <= 5; i++) this.scheduling[i] = "J1";
        // for (let i = 10; i <= 12; i++) this.scheduling[i] = "J2";

        fs.open("../../scheduling.txt", "r+", function (err, fd) {
            if (err && err.code === "ENOENT") {
                fs.open(path.resolve(__dirname, './scheduling.txt'), "w+", function (err, fd) {
                    fileUtils.writeFile(scheduling)
                })
                console.log("File created")
            } else {
                this.scheduling = fileUtils.readFile()
            }
            console.log("File opened successfully");
        });
    }

    findAvailableSlots(duration) {
        const slots = [];
        let freeCount = 0;
        let startIndex = -1;
        let slotId = 1;
        const upperBound = 3;

        for (let i = 0; i < this.scheduling.length; i++) {
            if (this.scheduling[i] === null) {
                if (freeCount === 0) {
                    startIndex = i;
                }
                freeCount++;
            } else {
                if (freeCount >= duration) {
                    slots.push({
                        id: slotId++,
                        start: startIndex,
                        end: i - 1,
                        length: freeCount
                    });
                    if (slots.length >= upperBound) return slots;
                }
                freeCount = 0;
                startIndex = -1;
            }
        }

        if (freeCount >= duration && slots.length < upperBound) {
            slots.push({
                id: slotId++,
                start: startIndex,
                end: this.scheduling.length - 1,
                length: freeCount
            });
        }

        return slots;
    }

    scheduleJob(id, startTime, execTime) {
        for (let i = 0; i < execTime; i++) {
            if (this.scheduling[i + startTime] !== null) {
                return false;
            }
        }

        for (let i = 0; i < execTime; i++) {
            this.scheduling[i + startTime] = id;
        }
        fileUtils.writeFile(this.scheduling)
        return true;
    }
}

module.exports = Recommender
