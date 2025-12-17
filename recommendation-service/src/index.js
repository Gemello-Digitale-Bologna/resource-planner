const express = require('express')
const app = express()
const port = 3000
const FeedbackLoop = require('./services/FeedbackLoop');
const avgRouter = require("./routes/avg")
const recommendationRouter = require("./routes/recommendation")
const { router: projectsRouter, setFeedbackLoopInstance } = require("./routes/projects") 
require('dotenv').config();

app.use(express.json())
app.use('/avg', avgRouter);
app.use('/recommendation', recommendationRouter);
app.use('/projects', projectsRouter);

// Il token lo scriviamo hardcoded nel manifest file
const loop = new FeedbackLoop(
    process.env.API_TOKEN,
    process.env.POLLING_INTERVAL_MS || 3000
);

// Passo l'istanza del feedback loop alle routes dei progetti
setFeedbackLoopInstance(loop); 

app.listen(port, () => {
    console.log("Server listening on port: " + port)

    // Avvio il feedback loop
    loop.start();
})
