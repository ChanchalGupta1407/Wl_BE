/**
 * Simple Node.js script to stress test a public API
 * Usage: node src/scripts/stress_test.js
 */

const ENDPOINT_URL = "https://restaurant-be.workleisure.in/api/entities"; // REPLACE THIS
const CONCURRENT_REQUESTS = 50; // Number of requests to send at exactly the same time
const TOTAL_BATCHES = 5; // How many times to repeat the concurrent batch
const DELAY_BETWEEN_BATCHES_MS = 1000;

async function makeRequest(id) {
    const startTime = Date.now();
    try {
        const response = await fetch(ENDPOINT_URL, {
            method: "GET", // Change to POST if needed
            headers: {
                "Content-Type": "application/json",
                // "Authorization": "Bearer YOUR_TOKEN" // Un-comment if token is needed
            },
            // body: JSON.stringify({ key: "value" }) // Un-comment if POST
        });
        
        const duration = Date.now() - startTime;
        return { id, status: response.status, duration, success: response.ok };
    } catch (error) {
        const duration = Date.now() - startTime;
        return { id, status: "ERROR", duration, success: false, error: error.message };
    }
}

async function runBatch(batchNumber) {
    console.log(`\n--- Starting Batch ${batchNumber} (${CONCURRENT_REQUESTS} concurrent requests) ---`);
    
    const promises = [];
    for (let i = 0; i < CONCURRENT_REQUESTS; i++) {
        promises.push(makeRequest(`${batchNumber}-${i}`));
    }

    // Promise.all fires all requests concurrently
    const results = await Promise.all(promises);
    
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    
    // Status code breakdown
    const statusCodes = results.reduce((acc, curr) => {
        acc[curr.status] = (acc[curr.status] || 0) + 1;
        return acc;
    }, {});

    const durations = results.map(r => r.duration);
    const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;
    const maxDuration = Math.max(...durations);
    const minDuration = Math.min(...durations);

    console.log(`Batch ${batchNumber} Results:`);
    console.log(`Success: ${successful} | Failed: ${failed}`);
    console.log(`Status Codes:`, statusCodes);
    console.log(`Response Time -> Avg: ${avgDuration.toFixed(2)}ms | Min: ${minDuration}ms | Max: ${maxDuration}ms`);
}

async function startStressTest() {
    console.log(`Starting stress test on ${ENDPOINT_URL}`);
    console.log(`Configuration: ${CONCURRENT_REQUESTS} concurrent requests x ${TOTAL_BATCHES} batches`);
    
    for (let i = 1; i <= TOTAL_BATCHES; i++) {
        await runBatch(i);
        if (i < TOTAL_BATCHES) {
            console.log(`Waiting ${DELAY_BETWEEN_BATCHES_MS}ms before next batch...`);
            await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES_MS));
        }
    }
    console.log(`\nStress test complete.`);
}

startStressTest();
