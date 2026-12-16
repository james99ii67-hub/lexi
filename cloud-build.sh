set -eu
export VITE_SUPABASE_URL=https://lexitest.supabase.co
export VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_mock
./node_modules/.bin/vite build --base=./ --outDir cloud-dist
LEXI_TEST_BUILD=1 node cache.js
