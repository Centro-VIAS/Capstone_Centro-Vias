const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const wranglerCli = require.resolve('wrangler');
const playwrightCli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');
const databaseName = 'centrovias-abet8c-test';
const runId = crypto.randomUUID();
const password = crypto.randomBytes(24).toString('base64url');
const salt = crypto.randomBytes(16);
const passwordHash = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
const encodedPasswordHash = [
  'pbkdf2_sha256',
  '100000',
  salt.toString('base64'),
  passwordHash.toString('base64'),
].join('$');
const adminEmail = `abet8c-${runId}@example.test`;
const githubTestToken = crypto.randomBytes(32).toString('hex');
const databaseId = crypto.randomUUID();
const testSchema = `
CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page_slug TEXT NOT NULL,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE comment_submissions (
  submitter_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE site_content (
  content_key TEXT PRIMARY KEY,
  content_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE wishlist_products (
  position INTEGER PRIMARY KEY CHECK (position BETWEEN 1 AND 4),
  item_id TEXT NOT NULL UNIQUE,
  asin TEXT,
  name TEXT NOT NULL,
  image_url TEXT,
  price TEXT,
  amazon_url TEXT NOT NULL,
  last_synced_at TEXT NOT NULL
);
INSERT INTO wishlist_products
  (position, item_id, asin, name, image_url, price, amazon_url, last_synced_at)
VALUES
  (1, 'test-item-1', 'B000000001', 'Artículo de prueba 1', 'https://m.media-amazon.com/images/I/test-product-1.jpg', '$19.99', 'https://www.amazon.com/dp/B000000001', '2026-12-10T00:00:00.000Z'),
  (2, 'test-item-2', 'B000000002', 'Artículo de prueba 2', 'https://m.media-amazon.com/images/I/test-product-2.jpg', NULL, 'https://www.amazon.com/dp/B000000002', '2026-12-10T00:00:00.000Z'),
  (3, 'test-item-3', 'B000000003', 'Artículo de prueba 3', NULL, '$29.99', 'https://www.amazon.com/dp/B000000003', '2026-12-10T00:00:00.000Z'),
  (4, 'test-item-4', 'B000000004', 'Artículo de prueba 4', 'https://m.media-amazon.com/images/I/test-product-4.jpg', '$39.99', 'https://www.amazon.com/dp/B000000004', '2026-12-10T00:00:00.000Z');
`;
const skippedReasons = {
  'CONTACT-FORM-001': 'No first-party contact form or submission endpoint exists on Contact & Admissions.',
  'FORMS-SAVE-001': 'A successful save requires an isolated GitHub test repository and token; no remote write was attempted.',
};

function featureForTestId(id) {
  if (id.startsWith('PUB-LOAD-')) return 'Public page loading';
  if (id.startsWith('NAV-')) return 'Public navigation';
  if (id.startsWith('RESP-')) return 'Responsive layout';
  if (id.startsWith('A11Y-')) return 'Accessibility';
  if (id.startsWith('COMMENT-')) return 'Public message form';
  if (id.startsWith('AUTH-')) return 'Administrator authentication';
  if (id.startsWith('PHOTO-')) return 'Photo management';
  if (id.startsWith('ACTIVITY-')) return 'Activity management';
  if (id.startsWith('FORMS-')) return 'Google Forms link management';
  if (id.startsWith('CONTACT-FORM-')) return 'Contact form';
  return 'Application behavior';
}

function expectedForTestId(id) {
  if (id.startsWith('PUB-LOAD-')) return 'Expected page title and a visible main heading.';
  if (id.startsWith('NAV-')) return 'The selected public navigation link opens its destination page.';
  if (id.startsWith('RESP-')) return 'The main heading remains visible with no horizontal document overflow.';
  if (id === 'A11Y-KEYBOARD-001') return 'Keyboard focus reaches and activates the skip link to the main content.';
  if (id === 'A11Y-LABELS-001') return 'Public message and administrator login fields have associated labels.';
  if (id === 'COMMENT-VALIDATION-001') return 'Required fields and length limits are enforced before submission.';
  if (id === 'COMMENT-SUCCESS-STORAGE-001') return 'A tagged message is submitted and retrievable from the isolated D1-backed admin queue.';
  if (id === 'AUTH-UNAUTHORIZED-001') return 'Unauthenticated protected APIs return 401 and the dashboard redirects to login.';
  if (id === 'AUTH-INVALID-001') return 'Invalid credentials display an error and do not enter the dashboard.';
  if (id === 'AUTH-VALID-SESSION-001') return 'Generated test credentials sign in and the session survives a dashboard refresh.';
  if (id === 'AUTH-LOGOUT-001') return 'Logout terminates the session and subsequent dashboard access redirects to login.';
  if (id === 'AUTH-RATE-LIMIT-001') return 'The sixth failed login attempt receives HTTP 429.';
  if (id === 'AUTH-COMMENT-RATE-001') return 'The immediate repeat submission receives HTTP 429.';
  if (id === 'PHOTO-VALIDATION-001') return 'Invalid slot, unsupported MIME type, and oversized file are rejected with HTTP 400.';
  if (id === 'ACTIVITY-ADMIN-001') return 'An authenticated administrator adds an activity record to D1 site content.';
  if (id === 'ACTIVITY-ADMIN-PANEL-001') return 'Activity management appears only in the lower story section for administrators.';
  if (id === 'ACTIVITY-PUBLIC-001') return 'A saved activity appears on the public activity page with its photo gallery.';
  if (id === 'FORMS-VALIDATION-001') return 'An unsafe form URL is rejected with HTTP 400 without a GitHub write.';
  if (id === 'FORMS-SAVE-001') return 'A valid form link can be saved using an isolated GitHub test repository.';
  if (id === 'CONTACT-FORM-001') return 'A first-party contact form validates and submits successfully.';
  return 'The test assertions pass.';
}

function markdownCell(value) {
  return String(value || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function collectSpecs(suites, output = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) {
      const testCase = spec.tests?.[0];
      const result = testCase?.results?.[testCase.results.length - 1];
      const match = spec.title.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (!match) continue;

      const [, id, procedure] = match;
      const status = result?.status || 'unknown';
      let actual = 'All assertions passed.';
      if (status === 'skipped') {
        actual =
          skippedReasons[id] ||
          'Skipped; see the test code and run report for its reason.';
      } else if (status === 'failed') {
        const errorMessage = result?.errors?.[0]?.message || 'Test did not pass.';
        const overflow = errorMessage.match(
          /horizontal overflow at (\d+)px:\s*(\{[^\r\n]+\})/,
        );
        if (id.startsWith('RESP-') && overflow) {
          const layout = JSON.parse(overflow[2]);
          const element = layout.overflowingElements?.[0];
          actual = element
            ? `Horizontal overflow: document ${layout.documentWidth}px at ${layout.viewportWidth}px; ${element.tag}#${element.id || '(no id)'} scrolls ${element.scrollWidth}px within ${element.clientWidth}px.`
            : `Horizontal overflow: document ${layout.documentWidth}px at ${layout.viewportWidth}px.`;
        } else {
          actual = errorMessage.split(/\r?\n/)[0].slice(0, 240);
        }
      }
      const executedAt = result?.startTime
        ? new Date(result.startTime).toISOString()
        : new Date().toISOString();

      output.push({
        id,
        feature: featureForTestId(id),
        procedure,
        expected: expectedForTestId(id),
        actual,
        status,
        executedAt,
      });
    }
    collectSpecs(suite.suites, output);
  }
  return output;
}

function writeCaseResults(jsonReport, reportRoot) {
  const report = JSON.parse(fs.readFileSync(jsonReport, 'utf8'));
  const cases = collectSpecs(report.suites);
  const counts = cases.reduce(
    (total, testCase) => {
      if (testCase.status === 'passed') total.passed += 1;
      else if (testCase.status === 'failed') total.failed += 1;
      else if (testCase.status === 'skipped') total.skipped += 1;
      return total;
    },
    { passed: 0, failed: 0, skipped: 0 },
  );
  const table = [
    '| Test ID | Feature | Test procedure | Expected result | Actual result | Status | Execution date | Evidence |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...cases.map((testCase) => {
      const evidence = '[Playwright HTML report](./playwright-report/index.html)';
      return `| ${markdownCell(testCase.id)} | ${markdownCell(testCase.feature)} | ${markdownCell(testCase.procedure)} | ${markdownCell(testCase.expected)} | ${markdownCell(testCase.actual)} | ${markdownCell(testCase.status.toUpperCase())} | ${testCase.executedAt.slice(0, 10)} | ${evidence} |`;
    }),
  ];
  const contents = [
    '# ABET 8(c) Automated Test Results',
    '',
    `Execution: ${new Date().toISOString()}`,
    '',
    `Results: ${counts.passed} passed, ${counts.failed} failed, ${counts.skipped} skipped (${cases.length} total).`,
    '',
    'The suite ran against an isolated local Wrangler Pages runtime with temporary D1/KV state and generated test credentials. No production site, real messages, photos, or GitHub repository was modified.',
    '',
    ...table,
    '',
  ].join('\n');

  fs.writeFileSync(path.join(reportRoot, 'case-results.md'), contents, 'utf8');
}

function copyWithoutLocalSecrets(source, destination) {
  fs.mkdirSync(destination, { recursive: true });

  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'wrangler.toml' ||
      entry.name.startsWith('.dev.vars') ||
      entry.name.startsWith('.env')
    ) {
      continue;
    }

    const sourcePath = path.join(source, entry.name);
    const destinationPath = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      copyWithoutLocalSecrets(sourcePath, destinationPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(sourcePath, destinationPath);
    }
  }
}

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

function runWrangler(args, cwd) {
  const result = spawnSync(process.execPath, [wranglerCli, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Wrangler command failed with exit code ${result.status}.`);
  }
}

async function waitForServer(server, url, output) {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Local Wrangler Pages server exited early.\n${output()}`);
    }

    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch (_error) {
      // The server is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  throw new Error(`Local Wrangler Pages server did not become ready.\n${output()}`);
}

async function stopServer(server) {
  if (server.exitCode !== null) return;

  const closed = new Promise((resolve) => server.once('close', resolve));
  server.kill('SIGINT');
  const stopped = await Promise.race([
    closed.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 8000)),
  ]);
  if (!stopped && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      closed,
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
}

async function main() {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cvias-abet8c-'));
  const siteRoot = path.join(temporaryRoot, 'site');
  const functionsRoot = path.join(siteRoot, 'functions');
  const persistRoot = path.join(temporaryRoot, 'wrangler-state');
  const configPath = path.join(siteRoot, 'wrangler.toml');
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const reportName = `ABET8C-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const reportRoot = path.join(__dirname, 'reports', reportName);
  const htmlReport = path.join(reportRoot, 'playwright-report');
  const jsonReport = path.join(reportRoot, 'results.json');
  const testOutput = path.join(reportRoot, 'test-results');
  let server;
  let serverOutput = '';
  let testExitCode = 1;

  try {
    copyWithoutLocalSecrets(path.join(root, 'Frontend'), siteRoot);
    copyWithoutLocalSecrets(path.join(root, 'Backend', 'functions'), functionsRoot);
    fs.mkdirSync(persistRoot, { recursive: true });
    fs.writeFileSync(
      configPath,
      [
        'name = "centrovias-abet8c-test"',
        'compatibility_date = "2026-11-19"',
        '',
        '[[d1_databases]]',
        'binding = "DB"',
        `database_name = "${databaseName}"`,
        `database_id = "${databaseId}"`,
        '',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(siteRoot, '.dev.vars'),
      [
        `ADMIN_EMAIL=${adminEmail}`,
        `ADMIN_PASSWORD_HASH=${encodedPasswordHash}`,
        `GITHUB_TOKEN=${githubTestToken}`,
        '',
      ].join('\n'),
      { encoding: 'utf8', mode: 0o600 },
    );

    runWrangler(
      [
        'd1',
        'execute',
        databaseName,
        '--local',
        '--persist-to',
        persistRoot,
        '--config',
        configPath,
        '--command',
        testSchema,
      ],
      siteRoot,
    );

    server = spawn(
      process.execPath,
      [
        wranglerCli,
        'pages',
        'dev',
        siteRoot,
        '--ip',
        '127.0.0.1',
        '--port',
        String(port),
        '--persist-to',
        persistRoot,
        '--kv',
        'SESSION_KV',
        '--log-level',
        'error',
      ],
      { cwd: siteRoot, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    server.stdout.on('data', (chunk) => {
      serverOutput += chunk.toString();
    });
    server.stderr.on('data', (chunk) => {
      serverOutput += chunk.toString();
    });

    await waitForServer(server, baseUrl, () => serverOutput);
    fs.mkdirSync(path.dirname(reportRoot), { recursive: true });
    const testResult = spawnSync(
      process.execPath,
      [playwrightCli, 'test', '--config', path.join(__dirname, 'playwright.config.js')],
      {
        cwd: root,
        stdio: 'inherit',
        env: {
          ...process.env,
          CV_TEST_BASE_URL: baseUrl,
          CV_TEST_ADMIN_EMAIL: adminEmail,
          CV_TEST_ADMIN_PASSWORD: password,
          CV_TEST_RUN_ID: runId,
          CV_REPORT_DIR: htmlReport,
          CV_JSON_REPORT: jsonReport,
          CV_TEST_OUTPUT_DIR: testOutput,
        },
      },
    );
    if (testResult.error) throw testResult.error;
    testExitCode = testResult.status === null ? 1 : testResult.status;
    if (fs.existsSync(jsonReport)) writeCaseResults(jsonReport, reportRoot);
  } finally {
    if (server) await stopServer(server);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    fs.rmSync(temporaryRoot, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500,
    });
  }

  console.log(`Playwright HTML report: ${path.join(htmlReport, 'index.html')}`);
  console.log(`Playwright JSON results: ${jsonReport}`);
  process.exitCode = testExitCode;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
