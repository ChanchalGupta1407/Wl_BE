require('dotenv').config({ path: __dirname + '/.env' });
const mongoose = require('mongoose');
const Table = require('./src/models/tables');
const Entity = require('./src/models/entity');
const Booking = require('./src/models/booking');

async function test() {
    await mongoose.connect(process.env.DB_URL);
    const entities = await Entity.find().limit(5);
    for (const entity of entities) {
        const tables = await Table.find({ entity: entity._id });
        console.log(`Entity ${entity.name} (${entity._id}): ${tables.length} tables`);
        if (tables.length > 0) {
            console.log(JSON.stringify(tables[0], null, 2));
        }
    }
    process.exit(0);
}
test();
