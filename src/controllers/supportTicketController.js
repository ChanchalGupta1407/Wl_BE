const SupportTicket = require('../models/supportTicket');
const Booking = require('../models/booking');
const { uploadToS3 } = require('../utils/s3Uploader');
const asyncErrorHandler = require('../utils/asyncErrorHandler');

/**
 * Create a new support ticket
 * @route POST /api/support-tickets
 */
const createSupportTicket = asyncErrorHandler(async (req, res) => {
  const { category, subject, description, bookingId } = req.body;
  const userId = req.user.user_id;

  // Validate booking if provided
  if (bookingId) {
    const booking = await Booking.findOne({ _id: bookingId, user_id: userId });
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found or does not belong to user',
      });
    }
  }

  // Handle image uploads
  let imageUrls = [];
  if (req.files && req.files.images) {
    const images = Array.isArray(req.files.images) ? req.files.images : [req.files.images];
    
    // Limit to 5 images
    if (images.length > 5) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 5 images allowed',
      });
    }

    // Upload each image to S3
    for (const image of images) {
      const result = await uploadToS3(image, 'support-tickets');
      if (result.success) {
        imageUrls.push(result.url);
      }
    }
  }

  const ticket = await SupportTicket.create({
    userId,
    bookingId: bookingId || null,
    category,
    subject,
    description,
    images: imageUrls,
  });

  await ticket.populate('userId', 'name email phone');
  if (ticket.bookingId) {
    await ticket.populate('bookingId');
  }

  res.status(201).json({
    success: true,
    message: 'Support ticket created successfully',
    data: ticket,
  });
});

/**
 * Get user's support tickets
 * @route GET /api/support-tickets/user/:userId
 */
const getUserSupportTickets = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { status, page = 1, limit = 10 } = req.query;

  // Ensure user can only access their own tickets
  if (req.user.user_id.toString() !== userId && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Unauthorized to access these tickets',
    });
  }

  const query = { userId };
  if (status) {
    query.status = status;
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const tickets = await SupportTicket.find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .populate('bookingId', 'booking_start_date booking_end_date booking_status entity_id')
    .populate({
      path: 'bookingId',
      populate: {
        path: 'entity_id',
        select: 'name',
      },
    });

  const total = await SupportTicket.countDocuments(query);

  res.status(200).json({
    success: true,
    data: tickets,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit)),
    },
  });
});

/**
 * Get single support ticket by ID
 * @route GET /api/support-tickets/:id
 */
const getSupportTicketById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const ticket = await SupportTicket.findById(id)
    .populate('userId', 'name email phone')
    .populate('adminId', 'name email')
    .populate({
      path: 'bookingId',
      populate: {
        path: 'entity_id',
        select: 'name address',
      },
    });

  if (!ticket) {
    return res.status(404).json({
      success: false,
      message: 'Support ticket not found',
    });
  }

  // Ensure user can only access their own tickets unless admin
  if (ticket.userId._id.toString() !== req.user.user_id && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Unauthorized to access this ticket',
    });
  }

  res.status(200).json({
    success: true,
    data: ticket,
  });
});

/**
 * Get all support tickets (Admin only)
 * @route GET /api/admin/support-tickets
 */
const getAllSupportTickets = asyncErrorHandler(async (req, res) => {
  const { status, priority, category, page = 1, limit = 10, search } = req.query;

  const query = {};
  if (status) query.status = status;
  if (priority) query.priority = priority;
  if (category) query.category = category;
  if (search) {
    query.$or = [
      { subject: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const tickets = await SupportTicket.find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .populate('userId', 'name email phone')
    .populate('bookingId', 'booking_start_date booking_end_date booking_status');

  const total = await SupportTicket.countDocuments(query);

  // Get counts by status for dashboard
  const statusCounts = await SupportTicket.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  res.status(200).json({
    success: true,
    data: tickets,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit)),
    },
    statusCounts: statusCounts.reduce((acc, item) => {
      acc[item._id] = item.count;
      return acc;
    }, {}),
  });
});

/**
 * Update support ticket status (Admin only)
 * @route PUT /api/admin/support-tickets/:id/status
 */
const updateTicketStatus = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const validStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid status value',
    });
  }

  const ticket = await SupportTicket.findByIdAndUpdate(
    id,
    { status, adminId: req.user.user_id },
    { new: true, runValidators: true }
  )
    .populate('userId', 'name email phone')
    .populate('adminId', 'name email');

  if (!ticket) {
    return res.status(404).json({
      success: false,
      message: 'Support ticket not found',
    });
  }

  res.status(200).json({
    success: true,
    message: 'Ticket status updated successfully',
    data: ticket,
  });
});

/**
 * Add admin response to ticket (Admin only)
 * @route PUT /api/admin/support-tickets/:id/respond
 */
const respondToTicket = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { adminResponse, status } = req.body;

  if (!adminResponse || adminResponse.trim().length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Admin response is required',
    });
  }

  const updateData = {
    adminResponse: adminResponse.trim(),
    adminId: req.user.user_id,
  };

  // Optionally update status along with response
  if (status) {
    const validStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    if (validStatuses.includes(status)) {
      updateData.status = status;
    }
  }

  const ticket = await SupportTicket.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  })
    .populate('userId', 'name email phone')
    .populate('adminId', 'name email')
    .populate('bookingId');

  if (!ticket) {
    return res.status(404).json({
      success: false,
      message: 'Support ticket not found',
    });
  }

  res.status(200).json({
    success: true,
    message: 'Response added successfully',
    data: ticket,
  });
});

module.exports = {
  createSupportTicket,
  getUserSupportTickets,
  getSupportTicketById,
  getAllSupportTickets,
  updateTicketStatus,
  respondToTicket,
};
