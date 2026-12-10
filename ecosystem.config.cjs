const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const keyPath = path.join(__dirname, 'server', '.admin-pin');
if (!fs.existsSync(keyPath)) {
  fs.writeFileSync(keyPath, randomBytes(24).toString('hex') + '\n', {
    mode: 0o600,
    flag: 'wx',
  });
}
const adminPin = fs.readFileSync(keyPath, 'utf8').trim();
if (!adminPin) throw new Error('The cash-top admin key must not be empty');

module.exports = {
  apps: [
    {
      name: 'cash-top-api',
      cwd: __dirname,
      script: 'server/server.mjs',
      interpreter: '/usr/bin/node',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '200M',
      exp_backoff_restart_delay: 1000,
      time: true,
      env: {
        NODE_ENV: 'production',
        PORT: '4100',
        CASH_DB: path.join(__dirname, 'server', 'cash.sqlite'),
        CASH_ADMIN_PIN: adminPin,
      },
    },
  ],
};
