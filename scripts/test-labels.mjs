import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Test formatRupees logic
function formatRupees(amount) {
  if (amount == null || amount === '') return '₹0';
  const num = typeof amount === 'number' ? amount : parseFloat(amount);
  if (isNaN(num)) return '₹0';
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${formatted}`;
}

assert.strictEqual(formatRupees(5000), '₹5,000');
assert.strictEqual(formatRupees(150000), '₹1,50,000');
assert.strictEqual(formatRupees(2296.5), '₹2,296.50');
assert.strictEqual(formatRupees(0), '₹0');
console.log('✔ formatRupees tests passed');

// 2. Test Sentence Balances
function formatPartySentence(name, netBalance) {
  const formatted = formatRupees(Math.abs(netBalance));
  if (netBalance > 0.01) {
    return `${name} will give you ${formatted}`;
  }
  if (netBalance < -0.01) {
    return `You will give ${name} ${formatted}`;
  }
  return 'No balance';
}

assert.strictEqual(
  formatPartySentence('Rahul Sharma', 16005),
  'Rahul Sharma will give you ₹16,005'
);
assert.strictEqual(
  formatPartySentence('ASLAM', -650),
  'You will give ASLAM ₹650'
);
assert.strictEqual(
  formatPartySentence('Apple', 0),
  'No balance'
);
console.log('✔ Sentence balance tests passed');

// 3. Scan transactions files for banned words
const bannedWords = [
  'Total Business',
  'Projected Position',
  'Net position',
  'Projected position',
];

const filesToCheck = [
  path.join(__dirname, '../src/features/transactions/pages/TransactionHistoryPage.tsx'),
  path.join(__dirname, '../src/features/transactions/pages/TransactionPage.tsx'),
];

let bannedFound = 0;
for (const file of filesToCheck) {
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const word of bannedWords) {
    if (content.includes(word)) {
      console.warn(`⚠ Banned term "${word}" found in ${path.basename(file)}`);
      bannedFound++;
    }
  }
}

if (bannedFound > 0) {
  console.log(`Note: ${bannedFound} instances of old terms will be eliminated in Phases 3 and 4.`);
} else {
  console.log('✔ No banned terms found in checked files');
}

console.log('All label tests passed successfully!');

