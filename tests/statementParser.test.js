import test from 'node:test';
import assert from 'node:assert/strict';
import CryptoJS from 'crypto-js';
import { parseStatement, groupTransactions } from '../src/utils/statementParser.js';

test('parseStatement parses LAYOUT_A rows and preserves exact source_hash and signs', () => {
  const rows = [
    ['', 'S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount (INR)', 'Deposit Amount (INR)', 'Balance (INR)'],
    ['', '1', '05/12/2026', '05/12/2026', '-', 'UPI/512345678901/Rahul Fuel/rahul@okaxis/UPI Pay', '1500.50', '', '10000'],
    ['', '2', '06-12-2026', '06-12-2026', '-', 'UPI/512345678902/UPI/client@ybl/Paid', '', '2500', '12500'],
    ['', '', '', '', '', 'Summary footer row without date', '0', '0', '12500'],
  ];

  const txns = parseStatement(rows);
  assert.equal(txns.length, 2);

  assert.equal(txns[0].date, '2026-12-05');
  assert.equal(txns[0].amount, -1500.5);
  assert.equal(txns[0].recipient_name, 'Rahul Fuel');
  assert.equal(txns[0].upi_id, 'rahul@okaxis');
  assert.equal(txns[0].transaction_id, '512345678901');
  assert.equal(
    txns[0].source_hash,
    CryptoJS.SHA256('Shri Vindvashini_2026-12-05_1500.5_UPI/512345678901/Rahul Fuel/rahul@okaxis/UPI Pay').toString()
  );

  assert.equal(txns[1].date, '2026-12-06');
  assert.equal(txns[1].amount, 2500);
  assert.equal(txns[1].recipient_name, 'client');
  assert.equal(txns[1].upi_id, 'client@ybl');
});

test('parseStatement parses LAYOUT_B and LAYOUT_PSV with deterministic txnId+date hash', () => {
  const layoutBRows = [
    ['No.', 'Transaction ID', 'Value Date', 'Posted Date', 'Cheque No.', 'Description', 'Cr/Dr', 'Transaction Amount', 'Balance'],
    ['1', 'TXN9988', '01/02/2026', '01/02/2026 10:15:00 AM', '-', 'NEFT-REF123-ACME CORP-123456789-SBIN0001', 'DR', '4,200.00', '50000'],
  ];

  const psvRows = [
    ['No.|Transaction ID|Value Date|Txn Posted Date|Cheque. No.|Description|DR/CR|Txn Amount(INR)|Available Balance(INR)'],
    ['1|PSV77|02/02/2026|02/02/2026 09:30:00||UPI/Ramesh/ramesh@okicici/pay|CR|850|50850'],
  ];

  const bTxns = parseStatement(layoutBRows);
  assert.equal(bTxns.length, 1);
  assert.equal(bTxns[0].transaction_id, 'TXN9988');
  assert.equal(bTxns[0].date, '2026-02-01');
  assert.equal(bTxns[0].amount, -4200);
  assert.equal(bTxns[0].recipient_name, 'ACME CORP');
  assert.equal(bTxns[0].account_number, '123456789');
  assert.equal(bTxns[0].source_hash, CryptoJS.SHA256('TXN9988_2026-02-01').toString());

  const psvTxns = parseStatement(psvRows);
  assert.equal(psvTxns.length, 1);
  assert.equal(psvTxns[0].amount, 850);
  assert.equal(psvTxns[0].upi_id, 'ramesh@okicici');
  assert.equal(psvTxns[0].source_hash, CryptoJS.SHA256('PSV77_2026-02-02').toString());
});

test('groupTransactions skips SYS_ALIASES, respects direction-aware UPI grouping, and merges aliases', () => {
  const payments = [
    { transaction_id: 'SYS_ALIASES', amount: 0, remarks: JSON.stringify({ RAHULFUEL: 'Rahul Fuel Pump' }) },
    {
      id: 1,
      date: '2026-12-05',
      amount: -500,
      recipient_name: 'Rahul Fuel',
      upi_id: 'rahul@okaxis',
      remarks: 'UPI/512345678901/Rahul Fuel/rahul@okaxis',
    },
    {
      id: 2,
      date: '2026-12-06',
      amount: 1200,
      recipient_name: 'Rahul',
      upi_id: 'rahul@okaxis',
      remarks: 'UPI/512345678902/Rahul/rahul@okaxis',
    },
  ];

  const aliases = {
    RAHULFUEL: 'Rahul Fuel Pump',
    'UPI:rahul@okaxis': 'Rahul Fuel Pump',
  };

  const groups = groupTransactions(payments, aliases);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, 'Rahul Fuel Pump');
  assert.equal(groups[0].totalPaid, 500);
  assert.equal(groups[0].totalReceived, 1200);
  assert.deepEqual(groups[0].originalKeys.sort(), ['RAHULFUEL', 'UPI:rahul@okaxis']);
});
