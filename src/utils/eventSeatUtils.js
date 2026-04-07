const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');

const getConfirmedBookedSeats = async (eventId, session) => {
  try {
    const registrations = await EventRegistration.find({
      eventId,
      joinedStatus: { $ne: 'Cancelled' },
    })
      .session(session)
      .lean();

    return registrations.reduce((sum, reg) => sum + Number(reg.bookedSeats || 0), 0);
  } catch (error) {
    console.error(`[getConfirmedBookedSeats] Error for event ${eventId}:`, error);
    return 0;
  }
};

const syncEventRemainingSeats = async (event, session) => {
  if (!event?._id) {
    return { usedSeats: 0, remainingSeats: Number(event?.remainingSeats || 0) };
  }

  const usedSeats = await getConfirmedBookedSeats(event._id, session);
  const computedRemainingSeats = Math.max(Number(event.capacity || 0) - usedSeats, 0);

  if (Number(event.remainingSeats) !== computedRemainingSeats) {
    await Event.updateOne(
      { _id: event._id },
      { $set: { remainingSeats: computedRemainingSeats } },
      { session },
    );
    event.remainingSeats = computedRemainingSeats;
  }

  return { usedSeats, remainingSeats: computedRemainingSeats };
};

const reserveEventSeats = async (event, bookedSeats, session) => {
  if (!event?._id) {
    throw new Error('Event not found');
  }

  const updatedEvent = await Event.findOneAndUpdate(
    {
      _id: event._id,
      remainingSeats: { $gte: Number(bookedSeats || 0) },
    },
    { $inc: { remainingSeats: -Number(bookedSeats || 0) } },
    { new: true, session },
  );

  if (!updatedEvent) {
    await syncEventRemainingSeats(event, session);
    throw new Error('Not enough seats available');
  }

  event.remainingSeats = updatedEvent.remainingSeats;
  return updatedEvent;
};

module.exports = {
  getConfirmedBookedSeats,
  syncEventRemainingSeats,
  reserveEventSeats,
};
