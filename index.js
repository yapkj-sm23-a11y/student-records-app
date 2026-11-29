// Entry point: loads instance metadata, starts the web server,
// and shuts down cleanly when Auto Scaling terminates the instance.
const db = require('./lib/db');
const instance = require('./lib/instance');
const { createApp } = require('./app');

const PORT = Number(process.env.APP_PORT) || 80;

instance.load().then((info) => {
  const app = createApp(db, info);
  const server = app.listen(PORT, () => {
    console.log(`Student Records app listening on port ${PORT} (instance ${info.instanceId}, ${info.az})`);
  });
  server.keepAliveTimeout = 65000; // longer than the ALB idle timeout (60s) to avoid 502s
  server.headersTimeout = 66000;

  const shutdown = (sig) => {
    console.log(`${sig} received, closing server...`);
    server.close(() => db.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
});
