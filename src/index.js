import cluster from 'node:cluster';

// Primary process only watches the server and restarts it; the worker runs the API.
if (cluster.isPrimary) await import('./supervisor.js');
else await import('./server.js');
