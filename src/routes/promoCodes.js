
const express = require('express'); 
const router = express.Router();

const { createPromoCode , getPromoCodes , deletePromoCode, updatePromoCode } = require('../controllers/promoCodesController');

router.post('/createPromoCode', createPromoCode);
router.get('/getPromoCodes', getPromoCodes);
router.delete('/deletePromoCode/:id', deletePromoCode);
router.put('/updatePromoCode/:id', updatePromoCode);
module.exports = router;
