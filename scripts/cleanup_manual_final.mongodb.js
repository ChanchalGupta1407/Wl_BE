/* --- MANUAL FINAL EXECUTION: Specific Email Cleanup --- */
use("prod_db");

/**
 * 1. CONFIGURATION: Add the emails you want to purge here.
 */
const emailsToClean = [
    "testuser+1@gmail.com"
];

// --- EXECUTION LOGIC ---

if (!emailsToClean || emailsToClean.length === 0) {
    print("Error: No emails provided in the 'emailsToClean' array.");
} else {
    // 2. Identify the User IDs
    const targetUsers = db.getCollection("users")
        .find({ email: { $in: emailsToClean } }, { _id: 1, email: 1 })
        .toArray();

    const userIds = targetUsers.map(u => u._id);
    const foundEmails = targetUsers.map(u => u.email);

    if (userIds.length === 0) {
        print(`--- SKIPPING CLEANUP ---`);
        print(`None of the provided emails were found in the 'users' collection.`);
    } else {
        print(`--- STARTING MANUAL PURGE for ${userIds.length} users ---`);
        print(`Targeting: ${foundEmails.join(", ")}`);

        // 3. Define the Deletion Plan
        const deletionMap = [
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
            { coll: "activesubscriptions", field: "user_id" },
            { coll: "bankdetails", field: "user_id" }
        ];

        // 4. Perform Deletions
        deletionMap.forEach(item => {
            const res = db.getCollection(item.coll).deleteMany({ [item.field]: { $in: userIds } });
            if (res.deletedCount > 0) {
                print(`[CLEANED] ${item.coll}: Removed ${res.deletedCount} associated records.`);
            }
        });

        // 5. Clean up Array Associations
        const convRes = db.getCollection("conversations").updateMany(
            { participants: { $in: userIds } },
            { $pull: { participants: { $in: userIds } } }
        );
        if (convRes.modifiedCount > 0) {
            print(`[UPDATED] conversations: Removed users from ${convRes.modifiedCount} participant arrays.`);
        }

        // 6. Handle Entity Ownership
        const entityRes = db.getCollection("entities").updateMany(
            { owner: { $in: userIds } },
            { $set: { owner: null, isDeleted: true } }
        );
        if (entityRes.modifiedCount > 0) {
            print(`[UPDATED] entities: Soft-deleted ${entityRes.modifiedCount} venues owned by these users.`);
        }

        // 7. Final Step: Delete User records
        const userRes = db.getCollection("users").deleteMany({ _id: { $in: userIds } });
        
        print(`--- MANUAL PURGE COMPLETE ---`);
        print(`PERMANENTLY REMOVED ${userRes.deletedCount} USERS.`);
    }
}
