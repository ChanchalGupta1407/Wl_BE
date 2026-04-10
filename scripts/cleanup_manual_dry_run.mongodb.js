/* --- MANUAL DRY RUN: Specific Email Cleanup --- */
use("prod_db");

/**
 * 1. CONFIGURATION: Add the emails you want to purge here.
 */
const emailsToClean = [
    "testuser+1@gmail.com",
    "dummy+99@example.com"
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
        print(`--- SKIPPING DRY RUN ---`);
        print(`None of the provided emails were found in the 'users' collection.`);
    } else {
        print(`--- MANUAL DRY RUN REPORT for ${userIds.length} users ---`);
        print(`Targeting: ${foundEmails.join(", ")}`);

        // 3. Map and Count Associated Records
        const impactScan = [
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

        impactScan.forEach(item => {
            const docCount = db.getCollection(item.coll).countDocuments({ [item.field]: { $in: userIds } });
            print(`[IMPACT] ${item.coll}: ${docCount} records will be DELETED.`);
        });

        const convCount = db.getCollection("conversations").countDocuments({ participants: { $in: userIds } });
        print(`[IMPACT] conversations: ${convCount} records will be UPDATED (users removed from participant arrays).`);

        const entityCount = db.getCollection("entities").countDocuments({ owner: { $in: userIds } });
        print(`[IMPACT] entities: ${entityCount} entities will be SOFT-DELETED (owner set to null).`);
    }
}
