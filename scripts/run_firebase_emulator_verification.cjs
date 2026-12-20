/**
 * 🇹🇭 SABAY BBQ - Combined Firebase Emulator Verification Script
 * -------------------------------------------------------------
 * Designed to execute inside:
 * firebase emulators:exec --only hosting,functions,firestore,auth,storage "node scripts/run_firebase_emulator_verification.cjs"
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5000';
const FUNCTIONS_URL = process.env.FUNCTIONS_URL || 'http://127.0.0.1:5001/sabay-bbq-order/asia-east1/api';

/**
 * Guard against accidentally loading a production-built dist/ bundle on Firebase Hosting Emulator (port 5000),
 * which would connect Puppeteer directly to live production Firestore/Auth instead of localhost:8080 / 9099.
 */
function assertEmulatorSafeDistBundle(targetBaseUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetBaseUrl);
  } catch {
    return;
  }

  if (parsedUrl.port !== '5000') {
    return;
  }

  if (process.env.ALLOW_NON_EMULATOR_DIST === 'true') {
    console.warn('⚠️  [SAFETY OVERRIDE] ALLOW_NON_EMULATOR_DIST=true set; skipping dist emulator bundle inspection.');
    return;
  }

  const assetsDir = path.join(rootDir, 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) {
    console.error(
      '\n🛑 [PROD-LEAK GUARD] Missing dist/assets directory while targeting Hosting port 5000.\n' +
      '   Please build the frontend in emulator mode first:\n' +
      '     npx vite build --mode emulator\n'
    );
    process.exit(1);
  }

  const jsFiles = fs.readdirSync(assetsDir).filter(f => /^index-.*\.js$/.test(f) || f.endsWith('.js'));
  if (jsFiles.length === 0) {
    console.error(
      '\n🛑 [PROD-LEAK GUARD] No built JS bundles found in dist/assets while targeting Hosting port 5000.\n' +
      '   Please build the frontend in emulator mode first:\n' +
      '     npx vite build --mode emulator\n'
    );
    process.exit(1);
  }

  // In emulator builds (`npx vite build --mode emulator`), VITE_USE_FIREBASE_EMULATOR === 'true'
  // keeps the active emulator connection branches (`Running in emulator mode.` + `connectFirestoreEmulator` / `localhost:9099`)
  // instead of tree-shaking them out in production builds.
  let hasActiveEmulatorBundle = false;
  for (const file of jsFiles) {
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    const hasFirestoreOrAuthEmu =
      (content.includes('localhost') && content.includes('8080')) ||
      content.includes('localhost:9099');
    const hasActiveEmulatorFlag =
      content.includes('Running in emulator mode.') ||
      content.includes('Connected to Local Firestore Emulator');
    if (hasFirestoreOrAuthEmu && hasActiveEmulatorFlag) {
      hasActiveEmulatorBundle = true;
      break;
    }
  }

  if (!hasActiveEmulatorBundle) {
    console.error(
      '\n🛑 [PROD-LEAK GUARD] Built bundle in dist/assets/ does NOT have Firebase Emulator mode enabled!\n' +
      '   Running E2E against port 5000 with a production dist build would hit LIVE production Firestore & Auth.\n' +
      '   Fix by rebuilding with emulator mode before running verification:\n' +
      '     npx vite build --mode emulator\n' +
      '   (Or point BASE_URL to a Vite emulator dev server, e.g. BASE_URL=http://localhost:3000)\n'
    );
    process.exit(1);
  }

  console.log('🛡️  [PROD-LEAK GUARD] Verified dist/assets bundle is built with active Firebase Emulator mode.');
}

function runStep(title, cmd, env = {}) {
  console.log('\n========================================================================');
  console.log(`▶️  [EMULATOR VERIFICATION] ${title}`);
  console.log(`💻  Command: ${cmd}`);
  console.log('========================================================================\n');
  const start = Date.now();
  try {
    execSync(cmd, {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        ...env
      }
    });
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`\n✅ ${title} completed successfully in ${elapsed}s.\n`);
    return true;
  } catch (err) {
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.error(`\n❌ ${title} failed after ${elapsed}s:`, err.message);
    throw err;
  }
}

async function main() {
  console.log('########################################################################');
  console.log('🚀 SABAY BBQ - FIREBASE EMULATOR SYSTEM VERIFICATION RUNNER');
  console.log(`   Target: ${BASE_URL} + Functions (${FUNCTIONS_URL}) + Firestore (8080)`);
  console.log('########################################################################\n');

  assertEmulatorSafeDistBundle(BASE_URL);

  // Step 1: Seed data into Firestore Emulator
  runStep('Step 1: Seed Firestore Emulator Fixtures', 'node scripts/seed-emulator.cjs', {
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080'
  });

  // Step 2: Measure Firebase Performance (Hosting + Functions)
  runStep('Step 2: Firebase Performance Measurement (Cold/Warm/Cache)', 'node scripts/measure_firebase_performance.cjs', {
    HOSTING_URL: BASE_URL,
    FUNCTIONS_URL
  });

  // Step 3: Run Browser Puppeteer Kitchen Gate Diagnostics (TC-EMU-01 ~ TC-EMU-04)
  runStep('Step 3: Kitchen Gate Diagnostics Matrix (TC-EMU-01 ~ TC-EMU-04)', 'node scripts/verify_kitchen_matrix_emulator.cjs', {
    BASE_URL
  });

  // Step 4: Run Browser Puppeteer E2E QA Audit against Firebase Hosting (12 Domains)
  runStep('Step 4: Puppeteer Browser E2E QA Audit Suite (12 Domains)', 'node scripts/run_e2e_qa_audit.cjs', {
    BASE_URL
  });

  // Step 5: Run Interactive Browser E2E Simulation (Customer -> KDS -> Cashier -> Inventory)
  runStep('Step 5: Full Interactive Browser E2E Simulation (6 Steps)', 'node scripts/verify_browser_interactive_e2e.cjs', {
    BASE_URL
  });

  // Step 6: Run Category Management Browser E2E Audit (5 Steps)
  runStep('Step 6: Category Management Browser E2E Suite (5 Steps)', 'node scripts/verify_category_browser_e2e.cjs', {
    BASE_URL
  });

  // Step 7: Run Operations Management Center 11-Tab Benchmark
  runStep('Step 7: Operations Management Center 11-Tab Audit', 'node scripts/verify_operations_center_emulator.cjs', {
    HOSTING_URL: BASE_URL,
    FUNCTIONS_URL
  });

  console.log('\n########################################################################');
  console.log('🎉 ALL FIREBASE EMULATOR SYSTEM VERIFICATION STEPS PASSED!');
  console.log('########################################################################\n');
}

main().catch(err => {
  console.error('\n💥 Firebase Emulator verification runner terminated with error:', err);
  process.exit(1);
});
