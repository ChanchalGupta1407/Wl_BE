const { fork } = require('child_process');
const path = require('path');

const AUDIT_TIMEOUT_MS = 20000; // 20 seconds timeout
let childProcess = null;
const pendingRequests = new Map();
let requestCounter = 0;

const startChildProcess = () => {
  childProcess = fork(path.join(__dirname, './aiAuditWorkerTask.js'), [], {
    env: { ...process.env }, // Pass environment variables
    stdio: 'inherit' // Optional: see logs in main console
  });

  childProcess.on('message', (result) => {
    const { id, ...data } = result;
    if (pendingRequests.has(id)) {
      const { resolve, timeout } = pendingRequests.get(id);
      clearTimeout(timeout);
      resolve(data);
      pendingRequests.delete(id);
    }
  });

  childProcess.on('error', (err) => {
    console.error('AI Audit Child Process Error:', err);
    for (const [id, req] of pendingRequests.entries()) {
      clearTimeout(req.timeout);
      req.resolve({
        success: false,
        isVerified: false,
        status: "Uncertain",
        reasoning: `AI Process Error: ${err.message}`
      });
      pendingRequests.delete(id);
    }
  });

  childProcess.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`AI Audit Child Process exited with code ${code}`);
    } else {
      console.log(`AI Audit Child Process exited gracefully.`);
    }
    for (const [id, req] of pendingRequests.entries()) {
      clearTimeout(req.timeout);
      req.resolve({
        success: false,
        isVerified: false,
        status: "Uncertain",
        reasoning: "AI Process terminated unexpectedly."
      });
      pendingRequests.delete(id);
    }
    childProcess = null;
  });
};

/**
 * Performs an AI Audit using a persistent Child Process.
 * This avoids the overhead of spawning a new process for each request.
 */
exports.performAiAudit = (imageUrl, targetType) => {
  return new Promise((resolve) => {
    if (!childProcess) {
      startChildProcess();
    }
    
    const id = ++requestCounter;

    const timeout = setTimeout(() => {
      if (pendingRequests.has(id)) {
        console.error(`AI Audit Child Process Timeout for ${targetType} (ID: ${id})`);
        resolve({
          success: false,
          isVerified: false,
          status: "Uncertain",
          reasoning: "AI Process timed out."
        });
        pendingRequests.delete(id);
      }
    }, AUDIT_TIMEOUT_MS);

    pendingRequests.set(id, { resolve, timeout });
    
    // Send the task to the child
    childProcess.send({ id, imageUrl, targetType });
  });
};
