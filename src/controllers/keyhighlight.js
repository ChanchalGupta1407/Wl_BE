const KeyHighlight = require("../models/keyhiglights");

// Add a new highlight (for both admin and entity)
exports.addHighlight = async (req, res) => {
  try {
    const { name, icon, createdBy, entityId, referenceId } = req.body;
    
    const newHighlight = new KeyHighlight({
      name,
      icon,
      createdBy,
      entityId: entityId || null, // null = admin highlight, non-null = entity highlight
      referenceId: referenceId || null,
    });
    
    await newHighlight.save();
    res.status(201).json({ success: true, data: newHighlight });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get admin highlights (global highlights available to all entities)
// Admin highlights are those with entityId: null
exports.getAdminHighlights = async (req, res) => {
  try {
    const { adminId } = req.params;
    
    const highlights = await KeyHighlight.find({
      createdBy: adminId,
      entityId: null, // Admin highlights have no entityId
    });
    
    res.json({ success: true, data: highlights });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get all available highlights for an entity (admin + entity's own highlights)
exports.getEntityHighlights = async (req, res) => {
  try {
    const { entityId } = req.params;
    
    // Get all admin highlights (entityId is null)
    const adminHighlights = await KeyHighlight.find({
      entityId: null
    }).populate("createdBy", "name email"); // Populate admin info
    
    // Get entity's own highlights
    const entityHighlights = await KeyHighlight.find({
      entityId,
    }).populate("referenceId").populate("createdBy", "name email");
    
    // Combine both arrays and mark permissions
    const allHighlights = [
      ...adminHighlights.map(highlight => ({
        ...highlight.toObject(),
        canDelete: false, // Entity cannot delete admin highlights
        canEdit: false,   // Entity cannot edit admin highlights
        source: 'admin',
        isSelected: false // Will be updated below if entity has selected this
      })),
      ...entityHighlights.map(highlight => ({
        ...highlight.toObject(),
        canDelete: true,  // Entity can delete their own highlights
        canEdit: true,    // Entity can edit their own highlights
        source: 'entity',
        isSelected: true  // Entity's own highlights are "selected"
      }))
    ];

    // Mark which admin highlights have been selected by this entity
    const selectedAdminHighlightIds = entityHighlights
      .filter(eh => eh.referenceId)
      .map(eh => eh.referenceId._id?.toString() || eh.referenceId.toString());

    allHighlights.forEach(highlight => {
      if (highlight.source === 'admin' && selectedAdminHighlightIds.includes(highlight._id.toString())) {
        highlight.isSelected = true;
      }
    });
    
    res.json({ success: true, data: allHighlights });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Entity selects/saves an admin highlight (creates their own copy)
exports.selectAdminHighlight = async (req, res) => {
  try {
    const { adminHighlightId, entityId, userId } = req.body;
    
    // Find the admin highlight
    const adminHighlight = await KeyHighlight.findOne({
      _id: adminHighlightId,
      entityId: null // Must be an admin highlight
    });
    
    if (!adminHighlight) {
      return res.status(404).json({ 
        success: false, 
        message: "Admin highlight not found" 
      });
    }
    
    // Check if entity already has selected this highlight
    const existingSelection = await KeyHighlight.findOne({
      entityId,
      referenceId: adminHighlightId
    });
    
    if (existingSelection) {
      return res.status(400).json({ 
        success: false, 
        message: "Highlight already selected by this entity" 
      });
    }
    
    // Create entity's copy of the admin highlight
    const entityHighlight = new KeyHighlight({
      name: adminHighlight.name,
      icon: adminHighlight.icon,
      createdBy: userId, // The user who selected it
      entityId,
      referenceId: adminHighlightId, // Reference to the original admin highlight
    });
    
    await entityHighlight.save();
    await entityHighlight.populate("referenceId");
    
    res.status(201).json({ 
      success: true, 
      data: entityHighlight,
      message: "Admin highlight selected successfully" 
    });
    
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Remove selection of an admin highlight (entity removes their copy)
exports.unselectAdminHighlight = async (req, res) => {
  try {
    const { adminHighlightId, entityId, userId } = req.body;
    
    // Find the entity's selection of the admin highlight
    const entitySelection = await KeyHighlight.findOne({
      entityId,
      referenceId: adminHighlightId
    });
    
    if (!entitySelection) {
      return res.status(404).json({ 
        success: false, 
        message: "Highlight selection not found" 
      });
    }
    
    // Check permission (only the user who selected it or entity owner can unselect)
    if (entitySelection.createdBy.toString() !== userId) {
      return res.status(403).json({ 
        success: false, 
        message: "You don't have permission to unselect this highlight" 
      });
    }
    
    await KeyHighlight.findByIdAndDelete(entitySelection._id);
    
    res.json({ 
      success: true, 
      message: "Highlight unselected successfully" 
    });
    
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Update highlight (with permission check)
exports.updateHighlight = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;
    
    const highlight = await KeyHighlight.findById(id);
    if (!highlight) {
      return res.status(404).json({ 
        success: false, 
        message: "Highlight not found" 
      });
    }
    
    // Check if user has permission to update
    if (highlight.createdBy.toString() !== userId) {
      return res.status(403).json({ 
        success: false, 
        message: "You don't have permission to update this highlight" 
      });
    }
    
    // Remove userId from update data to prevent modification
    const { userId: _, ...updateData } = req.body;
    
    const updated = await KeyHighlight.findByIdAndUpdate(id, updateData, {
      new: true,
    }).populate("referenceId");
    
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Delete highlight (with permission check)
exports.deleteHighlight = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;
    
    const highlight = await KeyHighlight.findById(id);
    if (!highlight) {
      return res.status(404).json({ 
        success: false, 
        message: "Highlight not found" 
      });
    }
    
    // Check if user has permission to delete
    if (highlight.createdBy.toString() !== userId) {
      return res.status(403).json({ 
        success: false, 
        message: "You don't have permission to delete this highlight" 
      });
    }
    
    // If deleting an admin highlight, also delete all entity selections of it
    if (highlight.entityId === null) {
      await KeyHighlight.deleteMany({ referenceId: id });
    }
    
    await KeyHighlight.findByIdAndDelete(id);
    res.json({ success: true, message: "Deleted successfully" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get only entity's own highlights (selected admin highlights + custom highlights)
exports.getOwnHighlights = async (req, res) => {
  try {
    const { entityId } = req.params;
    
    const highlights = await KeyHighlight.find({
      entityId,
    }).populate("referenceId").populate("createdBy", "name email");
    
    res.json({ success: true, data: highlights });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// In your backend controller
exports.addCustomHighlight = async (req, res) => {
  try {
    const { name, icon, createdBy, entityId } = req.body;
    
    // Validate required fields
    if (!name || !createdBy || !entityId) {
      return res.status(400).json({ 
        success: false, 
        message: "Name, createdBy, and entityId are required" 
      });
    }
    
    const newHighlight = new KeyHighlight({
      name,
      icon: icon || "Star",
      createdBy,
      entityId,
      referenceId: null, // Custom highlights have no reference to admin highlights
      isCustom: true, // Add this field to distinguish custom highlights
    });
    
    await newHighlight.save();
    res.status(201).json({ success: true, data: newHighlight });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get available admin highlights for selection (not selected by entity yet)
exports.getAvailableAdminHighlights = async (req, res) => {
  try {
    const { entityId } = req.params;
    
    // Get all admin highlights
    const adminHighlights = await KeyHighlight.find({
      entityId: null
    }).populate("createdBy", "name email");
    
    // Get already selected admin highlights by this entity
    const selectedHighlights = await KeyHighlight.find({
      entityId,
      referenceId: { $ne: null }
    }).select("referenceId");
    
    const selectedIds = selectedHighlights.map(sh => sh.referenceId.toString());
    
    // Filter out already selected highlights
    const availableHighlights = adminHighlights.filter(
      ah => !selectedIds.includes(ah._id.toString())
    );
    
    res.json({ success: true, data: availableHighlights });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};