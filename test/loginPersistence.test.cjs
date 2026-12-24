const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const School = require('../models/School');
const Lead = require('../models/Lead');
const { login } = require('../controllers/authController');

const password = 'Test-only-password-123!';

test('password login saves lastLogin and returns a token for an existing user', async (t) => {
  const hash = await bcrypt.hash(password, 4);
  const user = User.hydrate({
    _id: new mongoose.Types.ObjectId(), name: 'Test account', email: 'login@example.com',
    password: hash, authProvider: 'local', isActive: true
  });
  t.mock.method(User, 'findOne', (filter) => {
    assert.equal(filter.email, 'login@example.com');
    return { select: () => ({ populate: async () => user }) };
  });
  let saved;
  t.mock.method(User.collection, 'updateOne', async (filter, update) => {
    saved = update;
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  });
  const previousSecret = process.env.JWT_SECRET;
  const previousOtp = process.env.AUTH_OTP_REQUIRED;
  process.env.JWT_SECRET = 'test-only-signing-secret-with-at-least-32-characters';
  process.env.AUTH_OTP_REQUIRED = 'false';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousOtp === undefined) delete process.env.AUTH_OTP_REQUIRED;
    else process.env.AUTH_OTP_REQUIRED = previousOtp;
  });
  const response = {
    status(code) { this.statusCode = code; return this; },
    cookie() { return this; },
    json(body) { this.body = body; return this; }
  };
  await login({ body: { email: ' LOGIN@example.com ', password } }, response);
  assert.equal(response.statusCode, 200);
  assert.ok(response.body.token);
  assert.equal(response.body.data.password, undefined);
  assert.ok(saved.$set.lastLogin instanceof Date);
  assert.equal(user.password, hash, 'Logging in must not rehash the existing password');
});

test('new local users hash their password before the database insert', async (t) => {
  let stored;
  t.mock.method(User.collection, 'insertOne', async (document) => {
    stored = document;
    return { acknowledged: true, insertedId: document._id };
  });
  const user = new User({ name: 'New account', email: 'new@example.com', password });
  await user.save();
  assert.notEqual(stored.password, password);
  assert.equal(await user.matchPassword(password), true);
});

test('school save creates its slug before the database insert', async (t) => {
  let stored;
  t.mock.method(School.collection, 'insertOne', async (document) => {
    stored = document;
    return { acknowledged: true, insertedId: document._id };
  });
  await new School({ name: 'Example School', owner: new mongoose.Types.ObjectId() }).save();
  assert.equal(stored.slug, 'example-school');
});

test('lead validation normalizes the phone using supported middleware', async () => {
  const lead = new Lead({ schoolId: new mongoose.Types.ObjectId(), name: 'Test contact', phone: '+91 90000 00000' });
  await lead.validate();
  assert.equal(lead.phone, '919000000000');
});
