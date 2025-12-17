const express = require('express');
const schedulingController = require("../controllers/schedulingController")

const router = express.Router();

/*
 * Esempio richiesta:
{
    "id": "J3",
    "cpu": 1,
    "ram": 1,
    "network": 1,
    "execTime": 3
}
 */
router.post('/schedule', schedulingController.schedule);

/*
 * Esempio richiesta:
{
    "id": "J3",
    "startTime": 0,
    "execTime": 3
}
*/
router.post('/confirm', schedulingController.confirm);

module.exports = router;
