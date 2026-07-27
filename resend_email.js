const mongoose = require('mongoose');
require('dotenv').config();

const EventRegistration = require('./src/models/eventRegistration');
const Entity = require('./src/models/entity');
const { notifyUserJoinedEvent } = require('./src/helper/eventEmailHelper');
const qrcode = require('qrcode');

const run = async () => {
    try {
        await mongoose.connect(process.env.DB_URL);
        console.log('Connected to DB');

        const regId = '6a5a6c7b718a2619f5d728d4';
        const reg = await EventRegistration.findById(regId);
        
        if (!reg) {
            console.log('Registration not found');
            return;
        }

        const eventId = reg.eventId.toString();
        const userId = reg.userId.toString();
        
        // Generate QR code
        const qrData = JSON.stringify({ registrationId: reg._id, eventId });
        const qrCodeBase64 = await qrcode.toDataURL(qrData);

        // Send email
        console.log(`Sending email for Event ${eventId}, User ${userId}...`);
        await notifyUserJoinedEvent(eventId, userId, reg.bookedSeats, qrCodeBase64);
        console.log('Email sending process initiated successfully!');
        
        // Give it a brief moment to finish any underlying async tasks in notifyUserJoinedEvent
        await new Promise(res => setTimeout(res, 2000));
    } catch (e) {
        console.error('Error:', e);
    } finally {
        await mongoose.disconnect();
        console.log('Disconnected from DB');
    }
};

run();
