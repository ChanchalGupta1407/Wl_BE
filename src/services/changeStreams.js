const logger = require('../utils/logger');

/**
 * @module changeStreams
 * @description Sets up MongoDB Change Streams for real-time event processing.
 *
 * WHY THIS IS AN IMPROVEMENT:
 * - Change Streams use MongoDB's oplog (replication log) to watch for document changes.
 * - They are **server-side** — the DB pushes changes to your app, rather than polling.
 * - They are **resumable** — if the connection drops, it can resume from a "resume token".
 * - They are **multi-instance safe** — unlike Socket.io-only approaches, Change Streams
 *   work across multiple backend instances because the source of truth is the database.
 * - In a horizontally scaled deployment (e.g., 3 app servers behind a load balancer),
 *   Socket.io `emit()` only fires on the server that handled the request. But a Change
 *   Stream fires on ALL connected servers, so all clients get the update.
 *
 */

let changeStreamInstances = [];

/**
 * Initializes Change Streams for specified collections.
 * Call this AFTER the mongoose connection is established.
 *
 * @param {object} io - The Socket.io server instance
 */
function initializeChangeStreams(io) {
  if (!io) {
    logger.warn('[ChangeStreams] Socket.io instance not provided. Skipping initialization.');
    return;
  }

  try {
    // --- Booking Change Stream ---
    const Booking = require('../models/booking');
    const bookingStream = Booking.watch(
      [{ $match: { operationType: { $in: ['insert', 'update'] } } }],
      { fullDocument: 'updateLookup' }, // Returns the full document on update
    );

    bookingStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;

      const eventPayload = {
        action: change.operationType === 'insert' ? 'created' : 'statusChanged',
        booking: doc,
        entityId: doc.entity_id?.toString(),
        userId: doc.user_id?.toString(),
      };

      // Emit to entity-specific room
      if (doc.entity_id) {
        io.to(`entity:${doc.entity_id}`).emit('booking_update', eventPayload);
      }

      // Emit to user-specific room
      if (doc.user_id) {
        io.to(doc.user_id.toString()).emit('booking_update', eventPayload);
      }

      logger.debug(
        '[ChangeStreams] Booking %s event emitted for booking %s',
        change.operationType,
        doc._id,
      );
    });

    bookingStream.on('error', (err) => {
      logger.error('[ChangeStreams] Booking stream error: %s', err.message);
    });

    changeStreamInstances.push(bookingStream);
    logger.info('[ChangeStreams] Booking Change Stream initialized successfully.');

    // --- Event Change Stream ---
    const Event = require('../models/event');
    const eventStream = Event.watch(
      [{ $match: { operationType: { $in: ['insert', 'update'] } } }],
      { fullDocument: 'updateLookup' },
    );

    eventStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;

      const eventPayload = {
        action: change.operationType === 'insert' ? 'created' : 'statusChanged',
        event: doc,
      };

      // Emit to host
      if (doc.hostId) {
        io.to(doc.hostId.toString()).emit('event_update', eventPayload);
      }

      // Emit to venue
      if (doc.venueId) {
        io.to(`entity:${doc.venueId.toString()}`).emit('event_update', eventPayload);
      }

      logger.debug(
        '[ChangeStreams] Event %s event emitted for event %s',
        change.operationType,
        doc._id,
      );
    });

    eventStream.on('error', (err) => {
      logger.error('[ChangeStreams] Event stream error: %s', err.message);
    });

    changeStreamInstances.push(eventStream);
    logger.info('[ChangeStreams] Event Change Stream initialized successfully.');

    // --- ActiveSubscription Change Stream ---
    const ActiveSubscription = require('../models/activeSubscription');
    const subscriptionStream = ActiveSubscription.watch(
      [
        {
          $match: {
            operationType: 'update',
            'updateDescription.updatedFields.status': { $exists: true },
          },
        },
      ],
      { fullDocument: 'updateLookup' },
    );

    subscriptionStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;

      if (doc.subscriber) {
        io.to(doc.subscriber.toString()).emit('subscription_update', {
          action: 'statusChanged',
          subscription: doc,
          newStatus: doc.status,
        });
      }

      logger.debug('[ChangeStreams] Subscription status change event emitted for %s', doc._id);
    });

    subscriptionStream.on('error', (err) => {
      logger.error('[ChangeStreams] Subscription stream error: %s', err.message);
    });

    changeStreamInstances.push(subscriptionStream);
    logger.info('[ChangeStreams] ActiveSubscription Change Stream initialized successfully.');

    // --- EventInvite Change Stream ---
    const EventInvite = require('../models/eventInvite');
    const eventInviteStream = EventInvite.watch(
      [{ $match: { operationType: { $in: ['insert', 'update'] } } }],
      { fullDocument: 'updateLookup' },
    );

    eventInviteStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;

      if (doc.userId) {
        io.to(doc.userId.toString()).emit('notification', {
          type: 'INVITE_UPDATE',
          message: 'Your event invite status was updated.',
          data: { eventId: doc.eventId?.toString(), invite: doc },
        });
      }

      logger.debug(
        '[ChangeStreams] EventInvite %s event emitted for invite %s',
        change.operationType,
        doc._id,
      );
    });

    eventInviteStream.on('error', (err) => {
      logger.error('[ChangeStreams] EventInvite stream error: %s', err.message);
    });

    changeStreamInstances.push(eventInviteStream);
    logger.info('[ChangeStreams] EventInvite Change Stream initialized successfully.');
    // --- User Change Stream ---
    const User = require('../models/user');
    const userStream = User.watch(
      [
        {
          $match: { operationType: 'update', 'updateDescription.updatedFields': { $exists: true } },
        },
      ],
      { fullDocument: 'updateLookup' },
    );

    userStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;

      const updatedFields = change.updateDescription?.updatedFields || {};

      // If user was blocked or deleted, emit a force_logout event
      if (updatedFields.isBlocked === true || updatedFields.isDeleted === true) {
        io.to(doc._id.toString()).emit('force_logout', {
          reason: updatedFields.isDeleted ? 'ACCOUNT_DELETED' : 'ACCOUNT_BLOCKED',
          message: 'Your account has been deactivated or blocked by an administrator.',
        });
        logger.info(`[ChangeStreams] Emitted force_logout to user ${doc._id} due to block/delete.`);
      }
    });

    userStream.on('error', (err) => {
      logger.error('[ChangeStreams] User stream error: %s', err.message);
    });

    changeStreamInstances.push(userStream);
    logger.info('[ChangeStreams] User Change Stream initialized successfully.');
  } catch (err) {
    logger.error('[ChangeStreams] Failed to initialize: %s', err.message);
    logger.warn('[ChangeStreams] Change Streams require a MongoDB replica set or Atlas cluster.');
  }
}

/**
 * Gracefully closes all active Change Streams.
 * Call this during server shutdown.
 */
async function closeChangeStreams() {
  for (const stream of changeStreamInstances) {
    try {
      await stream.close();
    } catch (err) {
      logger.error('[ChangeStreams] Error closing stream: %s', err.message);
    }
  }
  changeStreamInstances = [];
  logger.info('[ChangeStreams] All Change Streams closed.');
}

module.exports = { initializeChangeStreams, closeChangeStreams };
