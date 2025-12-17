const Recommender = require("../services/Recommendation")
const N = 20;
const recommender = new Recommender(N, Array(N).fill(null))

exports.schedule = (req, res) => {
    const execTime = req.body.execTime
    if(execTime === undefined || execTime <= 0) {
        res.send("Error")
    }
    const slots = recommender.findAvailableSlots(execTime)
    res.send(JSON.stringify(slots))
}

exports.confirm = (req, res) => {
    const id = req.body.id;
    const startTime = req.body.startTime
    const execTime = req.body.execTime
    if(recommender.scheduleJob(id, startTime, execTime)) {
        res.send("Job scheduled successfully")
    } else {
        res.send("Error")
    }
}
