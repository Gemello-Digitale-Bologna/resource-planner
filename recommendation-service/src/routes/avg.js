const express = require('express');
const avgController = require("../controllers/avgController")

const router = express.Router();

router.get('/mem', avgController.memAvg);
router.get('/cpu', avgController.cpuAvg);

module.exports = router;


