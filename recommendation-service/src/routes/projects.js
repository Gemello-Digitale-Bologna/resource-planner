const express = require('express');
const router = express.Router();

// Importa il FeedbackLoop - dobbiamo passare l'istanza dall'index
let feedbackLoopInstance = null;

function setFeedbackLoopInstance(instance) {
    feedbackLoopInstance = instance;
}

router.get('/accessible', async (req, res) => {
    try {
        if (!feedbackLoopInstance) {
            return res.status(500).json({ 
                success: false, 
                error: 'FeedbackLoop non inizializzato' 
            });
        }

        // console.log('API: Richiesta progetti accessibili ricevuta');
        
        const result = await feedbackLoopInstance.getAccessibleProjects();
        
        const projectIds = result.projectIds || result;
        res.json({ 
            success: true, 
            projects: projectIds,
            count: projectIds.length,
            timestamp: new Date().toISOString()
        });
        
        // console.log(`API: Restituiti ${projectIds.length} progetti accessibili`);
        
    } catch (error) {
        console.error('API: Errore recupero progetti accessibili:', error.message);
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

module.exports = { router, setFeedbackLoopInstance };