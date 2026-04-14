/* --- ENTITY DRY RUN: Find Inactive/Deleted Entities --- */
use("prod_db");

/**
 * Criteria for "Dummy/Inactive" Entities:
 * 1. isDeleted: true
 * 2. activity_status: 'Deactive'
 * 3. audit_status: 'Rejected'
 */

const targetEntities = db.getCollection("entities").find({
    $or: [
        { isDeleted: true },
        { activity_status: "Deactive" },
        { audit_status: "Rejected" }
    ]
}, { _id: 1, name: 1, audit_status: 1, activity_status: 1, isDeleted: 1 }).toArray();

const entityIds = targetEntities.map(e => e._id);
const count = entityIds.length;

print(`--- ENTITY DRY RUN REPORT ---`);
print(`Found ${count} dummy/inactive entities.`);

if (count > 0) {
    print("Sample Targets:");
    printjson(targetEntities.slice(0, 3));

    const impactScan = [
        { coll: "bookings", field: "entity_id" },
        { coll: "tables", field: "entity" },
        { coll: "menus", field: "entity" },
        { coll: "foodorders", field: "entity" },
        { coll: "wallettransactions", field: "entityId" },
        { coll: "promocodes", field: "entity_id" },
        { coll: "feedbacks", field: "entityId" },
        { coll: "events", field: "venueId" },
        { coll: "communityposts", field: "entity" },
        { coll: "keyhighlights", field: "entityId" },
        { coll: "venuepresences", field: "entityId" }
    ];

    impactScan.forEach(item => {
        const docCount = db.getCollection(item.coll).countDocuments({ [item.field]: { $in: entityIds } });
        print(`[IMPACT] ${item.coll}: ${docCount} records will be DELETED.`);
    });

    // Check users who have these entities in their 'entities' array
    const userCount = db.getCollection("users").countDocuments({ entities: { $in: entityIds } });
    print(`[IMPACT] users: ${userCount} users will have these entities removed from their 'entities' array.`);

} else {
    print("No dummy entities found matching criteria.");
}
