// Set these before loading application config. No external database is used.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.JWT_EXPIRES_IN = '1h';
require('./runTests')
  .runAllTests()
  .catch(async () => {
    console.error('Integration suite aborted');
    await require('../config/db').closeDB();
    process.exitCode = 1;
  });
