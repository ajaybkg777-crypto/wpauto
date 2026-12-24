const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const User = require('../models/User');

test('Excel exports can be read back after ZIP dependency updates', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Contacts');
  sheet.addRow(['Name', 'Phone']);
  sheet.addRow(['Sample contact', '919000000000']);
  const buffer = await workbook.xlsx.writeBuffer();
  const imported = new ExcelJS.Workbook();
  await imported.xlsx.load(buffer);
  assert.equal(imported.getWorksheet('Contacts').getCell('A2').value, 'Sample contact');
  assert.equal(imported.getWorksheet('Contacts').getCell('B2').value, '919000000000');
});

test('user validation still rejects malformed email and missing local password', async () => {
  const user = new User({ name: 'Sample', email: 'invalid-email', authProvider: 'local' });
  await assert.rejects(user.validate(), (error) => {
    assert.ok(error.errors.email);
    assert.ok(error.errors.password);
    return true;
  });
});
