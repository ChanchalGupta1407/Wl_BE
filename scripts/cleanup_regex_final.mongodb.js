/* --- REGEX FINAL EXECUTION: Cascading Delete --- */
use("prod_db");

// 1. Define the regex for dummy emails (contains '+' before '@')
const dummyEmailRegex = /\+.*@/;

// 2. Find Target User IDs
const userIds = db.getCollection("users")
    .find({ email: { $regex: dummyEmailRegex } }, { _id: 1 })
    .toArray()
    .map(u => u._id);

if (userIds.length > 0) {
    print(`--- EXECUTING PERMANENT CLEANUP for ${userIds.length} users ---`);

    // 3. Delete associated data across all collections
    const collections = [
        { coll: "bookings", field: "user_id" },
        { coll: "notifications", field: "userId" },
        { coll: "wallettransactions", field: "user_id" },
        { coll: "paymenttransactions", field: "user_id" },
        { coll: "supporttickets", field: "user_id" },
        { coll: "feedbacks", field: "user_id" },
        { coll: "messages", field: "sender" },
        { coll: "eventregistrations", field: "user_id" },
        { coll: "venuepresences", field: "user_id" },
        { coll: "creditpoints", field: "user_id" },
        { coll: "activesubscriptions", field: "user_id" }
    ];

    collections.forEach(item => {
        const res = db.getCollection(item.coll).deleteMany({ [item.field]: { $in: userIds } });
        print(`[SUCCESS] ${item.coll}: Removed ${res.deletedCount} associated records.`);
    });

    // 4. Clean up Array Associations (Conversations)
    const convRes = db.getCollection("conversations").updateMany(
        { participants: { $in: userIds } },
        { $pull: { participants: { $in: userIds } } }
    );
    print(`[SUCCESS] conversations: Cleaned up ${convRes.modifiedCount} participant arrays.`);

    // 5. Handle Entity Ownership (Soft delete and Nullify ownership)
    const entityRes = db.getCollection("entities").updateMany(
        { owner: { $in: userIds } },
        { $set: { owner: null, isDeleted: true } }
    );
    print(`[SUCCESS] entities: Soft-deleted ${entityRes.modifiedCount} entities.`);

    // 6. Final: Delete the User records themselves
    const userRes = db.getCollection("users").deleteMany({ _id: { $in: userIds } });
    print(`--- PURGE COMPLETE ---`);
    print(`TOTAL USERS DELETED: ${userRes.deletedCount}`);

} else {
    print("Cleanup unnecessary: No matching users found.");
}
