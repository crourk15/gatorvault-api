const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isFloridaSchool,
  isCommittedElsewhere,
  isActiveUfTarget,
  filterActiveUfTargets,
} = require('../../lib/recruiting-target-filters');
const { filterAllowlistedTargets } = require('../../lib/recruiting-target-allowlist');

test('isFloridaSchool matches Gators variants', () => {
  assert.equal(isFloridaSchool('Florida'), true);
  assert.equal(isFloridaSchool('Florida Gators'), true);
  assert.equal(isFloridaSchool('Miami'), false);
  assert.equal(isFloridaSchool('Florida State'), false);
  assert.equal(isFloridaSchool('FSU'), false);
});

test('isCommittedElsewhere excludes non-UF commits', () => {
  assert.equal(isCommittedElsewhere({ committedTo: 'Miami' }), true);
  assert.equal(isCommittedElsewhere({ committedTo: 'Texas' }), true);
  assert.equal(isCommittedElsewhere({ committedTo: 'Florida' }), false);
  assert.equal(isCommittedElsewhere({ committedTo: 'Florida State' }), true);
  assert.equal(isCommittedElsewhere({ committedTo: null }), false);
});

test('isActiveUfTarget excludes UF commits and elsewhere commits', () => {
  assert.equal(isActiveUfTarget({ committedTo: 'Florida', status: 'committed' }), false);
  assert.equal(isActiveUfTarget({ committedTo: 'Miami', status: 'committed' }), false);
  assert.equal(isActiveUfTarget({ committedTo: 'Texas' }), false);
  assert.equal(isActiveUfTarget({ committedTo: null, status: 'uncommitted' }), true);
  assert.equal(
    isActiveUfTarget({ slug: 'raheem-floyd', committedTo: null, status: 'uncommitted', classYear: 2028 }),
    false,
    'verified UF commit slug never counts as an active target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'cyion-smith', committedTo: null, status: 'uncommitted', classYear: 2028 }),
    false,
    'Cyion Smith is a verified 2028 UF commit — never an active chase target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'samuel-bailey', committedTo: null, status: 'uncommitted', classYear: 2028 }),
    false,
    'Samuel Bailey is a verified 2028 UF commit — never an active chase target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'moreno-fisher', committedTo: null, status: 'uncommitted', classYear: 2027 }),
    false,
    'Moreno Fisher is a verified 2027 UF commit — never an active chase target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'adryan-cole', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'forced elsewhere-commit (Cole → Georgia) never counts as an active target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'man-robinson', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Robinson → Florida State must never count as an active 2028 chase target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'brysen-wright', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Wright → Miami must never count as an active 2028 chase target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'tranard-roberts', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Tranard → Alabama must never count as an active 2027 chase target'
  );
  const { getAllowlistSet, ALLOWLIST_2028 } = require('../../lib/recruiting-target-allowlist');
  assert.equal(ALLOWLIST_2028.includes('brysen-wright'), false);
  assert.equal(getAllowlistSet(2028).has('brysen-wright'), false);
});

test('filterAllowlistedTargets keeps curated Flip Watch commits and drops Royal after the Florida flip', () => {
  const { FLIP_WATCH_2027 } = require('../../lib/recruiting-target-allowlist');
  assert.ok(FLIP_WATCH_2027.includes('andre-hyppolite'));
  assert.equal(FLIP_WATCH_2027.includes('easton-royal'), false);
  const targets = filterAllowlistedTargets(
    [
      { slug: 'andre-hyppolite', name: 'Andre Hyppolite', classYear: 2027, committedTo: 'Miami' },
      { slug: 'jalen-brewster', name: 'Jalen Brewster', classYear: 2027, committedTo: 'Texas Tech' },
      { slug: 'easton-royal', name: 'Easton Royal', classYear: 2027, committedTo: 'Florida', status: 'committed' },
      { slug: 'adryan-cole', name: 'Adryan Cole', classYear: 2027, committedTo: 'Georgia' },
    ],
    2027
  );
  const slugs = targets.map((p) => p.slug);
  assert.ok(slugs.includes('andre-hyppolite'));
  assert.equal(slugs.includes('easton-royal'), false);
  assert.ok(slugs.includes('jalen-brewster'));
  assert.ok(!slugs.includes('adryan-cole'));
});

test('filterAllowlistedTargets keeps Flip Watch after elsewhere commits', () => {
  const { FLIP_WATCH_2027 } = require('../../lib/recruiting-target-allowlist');
  assert.deepEqual(FLIP_WATCH_2027, [
    'jalen-brewster',
    'keldrid-ben',
    'andre-hyppolite',
    'ace-alston',
  ]);
  const targets = filterAllowlistedTargets(
    [
      {
        slug: 'jalen-brewster',
        name: 'Jalen Brewster',
        classYear: 2027,
        category: 'target',
        status: 'committed',
        committedTo: 'Texas Tech',
        flipWatch: true,
      },
      {
        slug: 'keldrid-ben',
        name: 'Keldrid Ben',
        classYear: 2027,
        category: 'target',
        status: 'committed',
        committedTo: 'Oklahoma',
        flipWatch: true,
      },
      {
        slug: 'adryan-cole',
        name: 'Adryan Cole',
        classYear: 2027,
        category: 'target',
        status: 'committed',
        committedTo: 'Georgia',
      },
      {
        slug: 'elijah-guertin',
        name: 'Elijah Guertin',
        classYear: 2027,
        category: 'target',
        status: 'committed',
        committedTo: 'Penn State',
      },
    ],
    2027
  );
  const slugs = targets.map((p) => p.slug);
  assert.deepEqual(slugs, ['jalen-brewster', 'keldrid-ben']);
});

test('getAllowlistSet(2027) does not merge Lab soft-visit promotions', () => {
  const path = require('path');
  const fs = require('fs');
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gv-lab-2027-'));
  const prev = process.env.GV_LAB_PROMOTIONS_PATH;
  process.env.GV_LAB_PROMOTIONS_PATH = path.join(tmp, 'lab-promotions.json');
  delete require.cache[require.resolve('../../lib/lab-promotions-store')];
  delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
  const promotions = require('../../lib/lab-promotions-store');
  promotions.upsertStage('lab', {
    slug: 'soft-visit-noise',
    name: 'Soft Visit Noise',
    classYear: 2027,
    reasons: ['florida_visit'],
    sources: ['visit_log'],
  });
  const allowlist = require('../../lib/recruiting-target-allowlist');
  assert.equal(allowlist.getAllowlistSet(2027).has('soft-visit-noise'), false);
  assert.equal(allowlist.getAllowlistSet(2027).has('jalen-brewster'), true);
  if (prev == null) delete process.env.GV_LAB_PROMOTIONS_PATH;
  else process.env.GV_LAB_PROMOTIONS_PATH = prev;
  delete require.cache[require.resolve('../../lib/lab-promotions-store')];
  delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('getAllowlistSet(2027) ignores durable admin.slugs2027 pollution', () => {
  const path = require('path');
  const fs = require('fs');
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gv-admin-2027-'));
  const allowPath = path.join(tmp, 'admin-allowlist.json');
  fs.writeFileSync(
    allowPath,
    JSON.stringify({
      version: 1,
      slugs2027: ['xay-mincey', 'eric-mcfarland', 'rashaad-silver', 'seth-williams'],
      slugs2028: [],
      names: {},
    })
  );
  const prev = process.env.GV_ADMIN_ALLOWLIST_PATH;
  process.env.GV_ADMIN_ALLOWLIST_PATH = allowPath;
  delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
  delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
  const allowlist = require('../../lib/recruiting-target-allowlist');
  const set = allowlist.getAllowlistSet(2027);
  assert.deepEqual(
    [...set].sort(),
    [
      'ace-alston',
      'andre-hyppolite',
      'jalen-brewster',
      'keldrid-ben',
    ]
  );
  assert.equal(set.has('xay-mincey'), false);
  const admin = require('../../lib/admin-allowlist-store');
  assert.deepEqual(admin.loadAdminAllowlist().slugs2027, []);
  if (prev == null) delete process.env.GV_ADMIN_ALLOWLIST_PATH;
  else process.env.GV_ADMIN_ALLOWLIST_PATH = prev;
  delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
  delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('addToAdminAllowlist refuses Closing Class 2027 expands', () => {
  const path = require('path');
  const fs = require('fs');
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gv-admin-refuse-'));
  const allowPath = path.join(tmp, 'admin-allowlist.json');
  fs.writeFileSync(
    allowPath,
    JSON.stringify({ version: 1, slugs2027: [], slugs2028: [], names: {} })
  );
  const prev = process.env.GV_ADMIN_ALLOWLIST_PATH;
  process.env.GV_ADMIN_ALLOWLIST_PATH = allowPath;
  delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
  const admin = require('../../lib/admin-allowlist-store');
  const out = admin.addToAdminAllowlist({
    slug: 'xay-mincey',
    name: 'Xay Mincey',
    classYear: 2027,
  });
  assert.equal(out.added, false);
  assert.equal(out.reason, 'closing_class_2027_hard_locked');
  assert.deepEqual(admin.loadAdminAllowlist().slugs2027, []);
  if (prev == null) delete process.env.GV_ADMIN_ALLOWLIST_PATH;
  else process.env.GV_ADMIN_ALLOWLIST_PATH = prev;
  delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('filterAllowlistedTargets drops 2027 247 offer-list rows not on hunt allowlist', () => {
  const targets = filterAllowlistedTargets(
    [
      {
        slug: 'seth-williams',
        name: 'Seth Williams',
        classYear: 2027,
        committedTo: null,
        boardSource: '247-uf-board-sync',
        category: 'target',
        status: 'uncommitted',
      },
      {
        slug: 'andre-hyppolite',
        name: 'Andre Hyppolite',
        classYear: 2027,
        committedTo: 'Miami',
        boardSource: '247-uf-board-sync',
        category: 'target',
        status: 'committed',
      },
      {
        slug: 'jalen-brewster',
        name: 'Jalen Brewster',
        classYear: 2027,
        committedTo: 'Texas Tech',
        category: 'target',
        status: 'committed',
      },
      {
        slug: 'random-not-on-board',
        name: 'Random Prospect',
        classYear: 2027,
        committedTo: null,
        category: 'target',
        status: 'uncommitted',
      },
    ],
    2027
  );
  const slugs = targets.map((p) => p.slug).sort();
  // Open hunt + curated Flip Watch only — never raw 247 offer-list names.
  assert.deepEqual(slugs, ['andre-hyppolite', 'jalen-brewster']);
  assert.ok(!slugs.includes('seth-williams'));
  assert.ok(!slugs.includes('random-not-on-board'));
});

test('isActiveUfTarget excludes forced Miami/Notre Dame commits even when store looks open', () => {
  assert.equal(
    isActiveUfTarget({ slug: 'andre-hyppolite', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Hyppolite → Miami must never count as an active UF target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'ace-alston', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Alston → Notre Dame must never count as an active UF target'
  );
  assert.equal(
    isActiveUfTarget({ slug: 'monshun-sales', committedTo: null, status: 'uncommitted', category: 'target' }),
    false,
    'Sales → Indiana must never count as an active UF target'
  );
});

test('filterActiveUfTargets', () => {
  const out = filterActiveUfTargets([
    { committedTo: 'Florida' },
    { committedTo: 'Miami' },
    { committedTo: null },
  ]);
  assert.equal(out.length, 1);
});
