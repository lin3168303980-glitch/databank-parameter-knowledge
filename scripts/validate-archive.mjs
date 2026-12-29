// Zero-dependency validator for databank-parameter-knowledge archive integrity and conventions.
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const defaultRoot = resolve(import.meta.dirname, '..');
const SECRET_PATTERNS = [
  {name: 'github-token', re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/},
  {name: 'openai-key', re: /\bsk-[A-Za-z0-9]{20,}\b/},
  {name: 'google-api-key', re: /\bAIza[0-9A-Za-z\-_]{25,}\b/},
  {name: 'windows-user-path', re: /[A-Za-z]:\\Users\\[^\\\s"'`]+/},
  {name: 'bearer-token', re: /\bBearer\s+[A-Za-z0-9._\-]{20,}\b/},
];

function readJson(root, relPath, errors) {
  const full = join(root, relPath);
  if (!existsSync(full)) {
    errors.push(`Missing JSON file: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    errors.push(`Invalid JSON in ${relPath}: ${err.message}`);
    return null;
  }
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function validateArchive(root = defaultRoot) {
  const errors = [];
  const summary = {brands: 0, pools: 0, corrections: 0, sourceJsonFiles: 0, scannedFiles: 0};

  // 1. Validate brand-ids.json
  const brandDoc = readJson(root, 'data/brand-ids.json', errors);
  if (brandDoc) {
    if (!brandDoc.schemaVersion) errors.push('data/brand-ids.json: missing schemaVersion');
    if (!Array.isArray(brandDoc.brands)) {
      errors.push('data/brand-ids.json: brands must be an array');
    } else {
      summary.brands = brandDoc.brands.length;
      if (brandDoc.recordCount !== brandDoc.brands.length) {
        errors.push(`data/brand-ids.json: recordCount (${brandDoc.recordCount}) !== brands.length (${brandDoc.brands.length})`);
      }
      for (const b of brandDoc.brands) {
        if (typeof b.id !== 'string' || !b.id.trim() || typeof b.name !== 'string' || !b.name.trim()) {
          errors.push(`data/brand-ids.json: invalid brand entry ${JSON.stringify(b)}`);
          break;
        }
      }
    }
  }

  // 2. Validate brand-corrections.json & enforce known brand-ID regressions
  const corrDoc = readJson(root, 'data/brand-corrections.json', errors);
  if (corrDoc && Array.isArray(corrDoc.corrections)) {
    summary.corrections = corrDoc.corrections.length;
    const map = new Map(corrDoc.corrections.map(c => [c.brandName, c.brandId]));
    if (map.get('YSL/圣罗兰') !== '20112') errors.push('data/brand-corrections.json: YSL/圣罗兰 must map to "20112"');
    if (map.get('CARSLAN/卡姿兰') !== '48830') errors.push('data/brand-corrections.json: CARSLAN/卡姿兰 must map to "48830"');
    for (const c of corrDoc.corrections) {
      if (typeof c.brandId !== 'string') errors.push(`data/brand-corrections.json: brandId for ${c.brandName} must be string`);
    }
  } else {
    errors.push('data/brand-corrections.json: corrections must be an array');
  }

  // 3. Validate competitor-public-pools.json and verify every referenced labelsFile & source JSON exists
  const poolsDoc = readJson(root, 'data/competitor-public-pools.json', errors);
  if (poolsDoc && Array.isArray(poolsDoc.records)) {
    summary.pools = poolsDoc.records.length;
    if (poolsDoc.recordCount !== poolsDoc.records.length) {
      errors.push(`data/competitor-public-pools.json: recordCount (${poolsDoc.recordCount}) !== records.length (${poolsDoc.records.length})`);
    }
    const checkedSources = new Set();
    for (const r of poolsDoc.records) {
      if (r.sourceCrowdId != null && typeof r.sourceCrowdId !== 'string') {
        errors.push(`data/competitor-public-pools.json: sourceCrowdId must be string (index=${r.sourceIndex})`);
      }
      if (r.labelsFile && !existsSync(join(root, r.labelsFile))) {
        errors.push(`data/competitor-public-pools.json: missing labelsFile "${r.labelsFile}"`);
      }
      const srcRel = `sources/${r.sourceIndex}.json`;
      if (!checkedSources.has(srcRel)) {
        checkedSources.add(srcRel);
        if (existsSync(join(root, srcRel))) {
          readJson(root, srcRel, errors);
          summary.sourceJsonFiles++;
        } else {
          errors.push(`data/competitor-public-pools.json: missing source JSON "${srcRel}"`);
        }
      }
    }
  } else {
    errors.push('data/competitor-public-pools.json: records must be an array');
  }

  // 4. Verify duplicate legacy root CSV matches data/ CSV to prevent silent drift
  const rootCatCsv = join(root, 'category-id-translations.csv');
  const dataCatCsv = join(root, 'data/category-id-translations.csv');
  if (!existsSync(dataCatCsv)) {
    errors.push('Missing data/category-id-translations.csv');
  } else if (existsSync(rootCatCsv)) {
    const a = readFileSync(rootCatCsv, 'utf8');
    const b = readFileSync(dataCatCsv, 'utf8');
    if (a !== b) errors.push('Drift detected: root category-id-translations.csv differs from data/category-id-translations.csv');
  }

  // 5. Privacy & secret scan across tracked text/docs/json/scripts
  for (const full of walkFiles(root)) {
    const rel = relative(root, full).replaceAll('\\', '/');
    if (!/\.(md|json|mjs|ps1|csv|tsv|txt)$/i.test(rel)) continue;
    if (rel === 'scripts/validate-archive.mjs') continue;
    summary.scannedFiles++;
    const content = readFileSync(full, 'utf8');
    for (const {name, re} of SECRET_PATTERNS) {
      if (re.test(content)) errors.push(`Privacy check failed (${name}) in ${rel}`);
    }
  }

  return {ok: errors.length === 0, summary, errors};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = validateArchive();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
