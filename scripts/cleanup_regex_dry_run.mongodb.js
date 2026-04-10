/* --- REGEX DRY RUN: WorkLeisure Dummy Cleanup --- */
use("prod_db");

// 1. Define the regex for dummy emails (contains '+' before '@')
const dummyEmailRegex = /\+.*@/;

// 2. Find Target User IDs
const dummyUsers = db.getCollection("users").find(
    { email: { $regex: dummyEmailRegex } },
    { _id: 1, email: 1 }
).toArray();

const userIds = dummyUsers.map(u => u._id);
const count = userIds.length;

print(`--- DRY RUN REPORT ---`);
print(`Found ${count} dummy users matching the regex.`);

if (count > 0) {
    print("Sample Targets:");
    printjson(dummyUsers.slice(0, 3));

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

    // 4. Scan shared/array associations
    const convCount = db.getCollection("conversations").countDocuments({ participants: { $in: userIds } });
    print(`[IMPACT] conversations: ${convCount} records will be UPDATED (users removed from participant arrays).`);

    const entityCount = db.getCollection("entities").countDocuments({ owner: { $in: userIds } });
    print(`[IMPACT] entities: ${entityCount} entities will be SOFT-DELETED (owner set to null).`);

} else {
    print("No targets found. System is clean.");
}
