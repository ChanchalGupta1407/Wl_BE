const express = require('express');
const {
  createMasterData,
  getMasterDataById,
  updateMasterData,
  deleteMasterData,
} = require('../controllers/masterData');

const router = express.Router();

router
  .route('/masterdata')
  .post(createMasterData);
  // .get(getMasterData);

router
  .route('/masterdata/:id')
  .get(getMasterDataById)
  .put(updateMasterData)
  .delete(deleteMasterData);

module.exports = router;
