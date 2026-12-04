import { Worker } from 'node:worker_threads';

const workerFile = new URL('../workers/importWorker.js', import.meta.url);

export function runImport(filePath) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const worker = new Worker(workerFile, { workerData: { filePath, mongoUri: process.env.MONGO_URI } });

  worker.on('message', (message) => {
    if (message.type === 'progress') console.log(`[import] ${message.stage}`, message);
    if (message.type === 'done') resolve(message.summary);
    if (message.type === 'error') reject(new Error(message.error));
  });
  worker.on('error', reject);
  worker.on('exit', (code) => {
    if (code !== 0) reject(new Error(`Import worker exited with code ${code}`));
  });

  return promise;
}
