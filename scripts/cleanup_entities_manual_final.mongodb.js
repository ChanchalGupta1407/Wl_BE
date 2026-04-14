/* --- MANUAL ENTITY CLEANUP: Specific Entity Purge --- */
use("prod_db");

/**
 * 1. CONFIGURATION: Add the Entity IDs you want to purge here.
 */
const entityIdsToClean = [
    // ObjectId("67566f10398679f2913e6704")
];

// --- EXECUTION LOGIC ---

if (!entityIdsToClean || entityIdsToClean.length === 0) {
    print("Error: No entity IDs provided in the 'entityIdsToClean' array.");
} else {
    const targetEntities = db.getCollection("entities")
        .find({ _id: { $in: entityIdsToClean } }, { _id: 1, name: 1 })
        .toArray();

    if (targetEntities.length === 0) {
        print(`--- SKIPPING CLEANUP ---`);
        print(`None of the provided IDs were found in the 'entities' collection.`);
    } else {
        const entityIds = targetEntities.map(e => e._id);
        print(`--- STARTING MANUAL PURGE for ${entityIds.length} entities ---`);
        print(`Targeting: ${targetEntities.map(e => e.name).join(", ")}`);

        // 2. Cascading Deletions
        const deletionMap = [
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

        deletionMap.forEach(item => {
            const res = db.getCollection(item.coll).deleteMany({ [item.field]: { $in: entityIds } });
            if (res.deletedCount > 0) {
                print(`[CLEANED] ${item.coll}: Removed ${res.deletedCount} associated records.`);
            }
        });

        // 3. Update User references
        const userUpdate = db.getCollection("users").updateMany(
            { entities: { $in: entityIds } },
            { $pull: { entities: { $in: entityIds } } }
        );
        print(`[UPDATED] users: Removed entities from ${userUpdate.modifiedCount} user profiles.`);

        // 4. Final Step: Delete the Entity records themselves
        const entityRes = db.getCollection("entities").deleteMany({ _id: { $in: entityIds } });
        
        print(`--- ENTITY PURGE COMPLETE ---`);
        print(`PERMANENTLY REMOVED ${entityRes.deletedCount} ENTITIES.`);
    }
}
