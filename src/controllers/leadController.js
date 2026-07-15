const Lead = require('../models/lead');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');
const { LEAD_STATUSES, LEAD_ACTIVITY_TYPES } = require('../constants/leadConstants');

/* ─────────────────────────────────────────────────────────────────────
 *  Helpers
 * ───────────────────────────────────────────────────────────────────── */

const createLeadActivity = ({ type = 'system', text, actor = 'admin', date = new Date() }) => ({
  type,
  text,
  actor,
  date,
});

/**
 * Maps a Lead document to a clean API response shape.
 * All consumers (table, detail page, form) get the same structure.
 */
const mapLead = (lead) => ({
  _id: lead._id,
  name: lead.name || 'N/A',
  email: lead.email || 'N/A',
  phone: lead.phone || 'N/A',
  type: 'Lead',
  status: lead.status || 'New',
  source: lead.source || 'N/A',
  sourceType: lead.sourceType || 'other',
  owner: lead.owner || 'N/A',
  city: lead.city || 'N/A',
  tags: Array.isArray(lead.tags) && lead.tags.length > 0 ? lead.tags : [],
  notes: lead.notes || null,
  nextFollowUp: lead.nextFollowUp || null,
  lastActivity: lead.lastActivity || lead.updatedAt || lead.createdAt,
  userId: lead.userId || null,
  activities: Array.isArray(lead.activities)
    ? lead.activities
        .filter((a) => a?.text)
        .map((a) => ({
          id: String(a._id),
          type: a.type || 'system',
          text: a.text,
          date: a.date,
          actor: a.actor || 'admin',
        }))
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
    : [],
  createdAt: lead.createdAt,
  updatedAt: lead.updatedAt,
});

/* ─────────────────────────────────────────────────────────────────────
 *  Shared tag parser — accepts a comma string or an array
 * ───────────────────────────────────────────────────────────────────── */
const parseTags = (tags) => {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  return String(tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
};

/* ─────────────────────────────────────────────────────────────────────
 *  POST /admin/leads
 *  Create a new lead manually from the admin panel
 * ───────────────────────────────────────────────────────────────────── */
exports.createAdminLead = asyncErrorHandler(async (req, res) => {
  const missingFields = validateRequiredFields(req.body, ['name', 'email']);
  if (missingFields) return error(res, 400, missingFields);

  const {
    name,
    email,
    phone,
    status = 'New',
    source = 'Admin Created',
    owner,
    city,
    tags,
    notes,
    nextFollowUp,
  } = req.body;

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!normalizedEmail) return error(res, 400, 'Email is required');
  if (!LEAD_STATUSES.includes(status)) return error(res, 400, 'Invalid lead status');

  const existing = await Lead.findOne({ email: normalizedEmail });
  if (existing) return error(res, 409, 'A lead with this email already exists');

  const now = new Date();
  const initialText = notes
    ? 'Lead created by admin with initial notes.'
    : 'Lead created by admin.';

  const lead = await Lead.create({
    name: String(name).trim(),
    email: normalizedEmail,
    phone: phone ? String(phone).trim() : null,
    status,
    source: source || 'Admin Created',
    sourceType: 'admin_created',
    owner: owner ? String(owner).trim() : null,
    city: city ? String(city).trim() : null,
    tags: parseTags(tags),
    notes: notes ? String(notes).trim() : null,
    nextFollowUp: nextFollowUp ? new Date(nextFollowUp) : null,
    lastActivity: now,
    activities: [
      createLeadActivity({ type: 'system', text: initialText, actor: 'admin', date: now }),
    ],
  });

  return success(res, 201, 'Lead created successfully', { data: mapLead(lead) });
});

/* ─────────────────────────────────────────────────────────────────────
 *  GET /admin/leads
 *  Fetch all leads — filtered at the DB level (no in-memory scan)
 * ───────────────────────────────────────────────────────────────────── */
exports.getAdminLeads = asyncErrorHandler(async (req, res) => {
  const leads = await Lead.find({})
    .select('-activities') // activities are expensive; fetched individually on detail page
    .sort({ createdAt: -1 })
    .lean();

  return success(res, 200, 'Successfully fetched leads', {
    totalLeads: leads.length,
    data: leads.map(mapLead),
  });
});

/* ─────────────────────────────────────────────────────────────────────
 *  GET /admin/leads/:leadId
 *  Fetch a single lead by its standard MongoDB ObjectId
 * ───────────────────────────────────────────────────────────────────── */
exports.getAdminLeadById = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const lead = await Lead.findById(leadId).lean();

  if (!lead) return error(res, 404, 'Lead not found');

  return success(res, 200, 'Lead fetched successfully', { data: mapLead(lead) });
});

/* ─────────────────────────────────────────────────────────────────────
 *  PUT /admin/leads/:leadId
 *  Update lead fields and auto-generate audit activity entries
 * ───────────────────────────────────────────────────────────────────── */
exports.updateAdminLead = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const lead = await Lead.findById(leadId).lean();
  if (!lead) return error(res, 404, 'Lead not found');

  const { name, email, phone, status, source, owner, city, tags, notes, nextFollowUp } = req.body;

  if (status && !LEAD_STATUSES.includes(status)) return error(res, 400, 'Invalid lead status');

  const now = new Date();
  const activityEntries = [];
  const updateData = { lastActivity: now };

  if (typeof name !== 'undefined') updateData.name = name;
  if (typeof email !== 'undefined') updateData.email = String(email).trim().toLowerCase();
  if (typeof phone !== 'undefined') updateData.phone = phone || null;

  if (typeof status !== 'undefined') {
    updateData.status = status;
    if (status !== lead.status) {
      activityEntries.push(
        createLeadActivity({
          text: `Status changed from ${lead.status || 'N/A'} to ${status}.`,
          actor: 'admin',
          date: now,
        }),
      );
    }
  }

  if (typeof source !== 'undefined') {
    updateData.source = source || lead.source;
    if ((source || lead.source) !== lead.source) {
      activityEntries.push(
        createLeadActivity({
          text: `Source updated to ${source}.`,
          actor: 'admin',
          date: now,
        }),
      );
    }
  }

  if (typeof owner !== 'undefined') {
    updateData.owner = owner || null;
    if ((owner || null) !== (lead.owner || null)) {
      activityEntries.push(
        createLeadActivity({
          text: owner ? `Owner assigned to ${owner}.` : 'Owner was cleared.',
          actor: 'admin',
          date: now,
        }),
      );
    }
  }

  if (typeof city !== 'undefined') {
    updateData.city = city || null;
    if ((city || null) !== (lead.city || null)) {
      activityEntries.push(
        createLeadActivity({
          text: city ? `City updated to ${city}.` : 'City was cleared.',
          actor: 'admin',
          date: now,
        }),
      );
    }
  }

  if (typeof notes !== 'undefined') {
    updateData.notes = notes || null;
    if ((notes || null) !== (lead.notes || null)) {
      activityEntries.push(
        createLeadActivity({ text: 'Notes updated.', actor: 'admin', date: now }),
      );
    }
  }

  if (typeof nextFollowUp !== 'undefined') {
    updateData.nextFollowUp = nextFollowUp ? new Date(nextFollowUp) : null;
    const oldIso = lead.nextFollowUp ? new Date(lead.nextFollowUp).toISOString() : null;
    const newIso = nextFollowUp ? new Date(nextFollowUp).toISOString() : null;
    if (oldIso !== newIso) {
      activityEntries.push(
        createLeadActivity({
          text: nextFollowUp
            ? `Next follow-up scheduled for ${new Date(nextFollowUp).toISOString().slice(0, 10)}.`
            : 'Next follow-up cleared.',
          actor: 'admin',
          date: now,
        }),
      );
    }
  }

  if (typeof tags !== 'undefined') {
    updateData.tags = parseTags(tags);
  }

  const updateOp = { $set: updateData };
  if (activityEntries.length > 0) {
    updateOp.$push = { activities: { $each: activityEntries, $position: 0 } };
  }

  const updated = await Lead.findByIdAndUpdate(lead._id, updateOp, { new: true }).lean();
  if (!updated) return error(res, 404, 'Lead not found');

  return success(res, 200, 'Lead updated successfully', { data: mapLead(updated) });
});

/* ─────────────────────────────────────────────────────────────────────
 *  POST /admin/leads/:leadId/activities
 *  Add a manual note/activity to the lead timeline
 * ───────────────────────────────────────────────────────────────────── */
exports.addAdminLeadActivity = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const { text, type = 'note' } = req.body;

  const lead = await Lead.findById(leadId).lean();
  if (!lead) return error(res, 404, 'Lead not found');

  const trimmedText = String(text || '').trim();
  if (!trimmedText) return error(res, 400, 'Activity text is required');
  if (!LEAD_ACTIVITY_TYPES.includes(type)) return error(res, 400, 'Invalid activity type');

  const now = new Date();
  const updated = await Lead.findByIdAndUpdate(
    lead._id,
    {
      $set: { lastActivity: now },
      $push: {
        activities: {
          $each: [createLeadActivity({ type, text: trimmedText, actor: 'admin', date: now })],
          $position: 0,
        },
      },
    },
    { new: true },
  ).lean();

  if (!updated) return error(res, 404, 'Lead not found');

  return success(res, 200, 'Activity added successfully', { data: mapLead(updated) });
});

/* ─────────────────────────────────────────────────────────────────────
 *  DELETE /admin/leads/:leadId
 *  Soft-deletes the lead document (isDeleted flag)
 *  NOTE: This does NOT touch the User collection — no data-integrity
 *  conflicts with re-registration via the same email.
 * ───────────────────────────────────────────────────────────────────── */
exports.deleteAdminLead = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const lead = await Lead.findById(leadId).lean();
  if (!lead) return error(res, 404, 'Lead not found');

  await Lead.findByIdAndUpdate(lead._id, {
    $set: { isDeleted: true, lastActivity: new Date() },
  });

  return success(res, 200, 'Lead deleted successfully');
});
