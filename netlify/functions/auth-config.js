const { reply } = require('../lib/shared');
exports.handler = async () => reply(200, {
  url: process.env.SUPABASE_URL || null,
  anonKey: process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || null
});
