const { fork } = require('child_process');
const path = require('path');

const AUDIT_TIMEOUT_MS = 20000; // 20 seconds timeout

/**
 * Performs an AI Audit using a separate Child Process.
 * This avoids "Module did not self-register" errors with native modules like onnxruntime.
 */
exports.performAiAudit = (imageUrl, targetType) => {
  return new Promise((resolve) => {
    // Fork a new process
    const child = fork(path.join(__dirname, './aiAuditWorkerTask.js'), [], {
      env: { ...process.env }, // Pass environment variables
      stdio: 'inherit' // Optional: see logs in main console
    });

    let isResolved = false;

    const timeout = setTimeout(() => {
      if (!isResolved) {
        isResolved = true;
        console.error(`AI Audit Child Process Timeout for ${targetType}`);
        resolve({
          success: false,
          isVerified: false,
          status: "Uncertain",
          reasoning: "AI Process timed out."
        });
        child.kill();
      }
    }, AUDIT_TIMEOUT_MS);

    // Send the task to the child
    child.send({ imageUrl, targetType });

    child.on('message', (result) => {
      if (!isResolved) {
        isResolved = true;
        clearTimeout(timeout);
        resolve(result);
        child.kill(); // Kill the process once done
      }
    });

    child.on('error', (err) => {
      if (!isResolved) {
        isResolved = true;
        clearTimeout(timeout);
        console.error('AI Audit Child Process Error:', err);
        resolve({
          success: false,
          isVerified: false,
          status: "Uncertain",
          reasoning: `AI Process Error: ${err.message}`
        });
        child.kill();
      }
    });

    child.on('exit', (code) => {
      if (!isResolved && code !== 0 && code !== null) {
        isResolved = true;
        clearTimeout(timeout);
        console.error(`AI Audit Child Process exited with code ${code}`);
        resolve({
          success: false,
          isVerified: false,
          status: "Uncertain",
          reasoning: "AI Process terminated unexpectedly."
        });
      }
    });
  });
};
