const express = require('express');
const router = express.Router();
const {
    addEntity, 
    getEntity, 
    getEntityById, 
    updateProfile,
    addMenuItem,
    getMenuItem,
    getMenuItemById,
    editMenuItem,
    deleteMenuItem,
    addAmenity,
    getAmenity,
    getAmenityById,
    editAmenity,
    deleteAmenity,
    addSpace,
    getSpace,
    getSpaceById,
    editSpace,
    deleteSpace,
    searchEntities,
    updateEntityTiming,
    getAllEntitiesForAdmin,
} = require('../controllers/entity');


// Entity management routes
router.post('/entities', addEntity);
router.post('/filter', getEntity);
router.get('/search-entities', searchEntities);
router.get('/admin/entities', getAllEntitiesForAdmin);
router.get('/entity/:id', getEntityById);
router.put('/profile/:id', updateProfile);

//routes for menu management
router.post('/addMenuItem', addMenuItem);
router.get('/getMenuItem', getMenuItem);
router.get('/getmenuItemById/:id', getMenuItemById);
router.put('/editMenuItem/:id', editMenuItem);
router.delete('/deleteMenuItem/:id', deleteMenuItem);


//routes for amenity management
router.post('/addAmenity', addAmenity);
router.get('/getAmenity', getAmenity);
router.get('/getAmenityById/:id', getAmenityById);
router.put('/editAmenity/:id', editAmenity);
router.delete('/deleteAmenity/:id', deleteAmenity);


//routes for space management 
router.post('/addSpace', addSpace);
router.get('/getSpace', getSpace);
router.get('/getSpaceById/:id', getSpaceById);
router.put('/editSpace/:id', editSpace);
router.delete('/deleteSpace/:id', deleteSpace);

//route for update entity timings 
router.put('/update-timing', updateEntityTiming);

module.exports = router;
