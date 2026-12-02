import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { startTestApp } from './helpers/app.js';

let t;
let a;
let b;
const lathe = { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200', name: 'Bay 3' };

before(async () => {
  t = await startTestApp();
  a = await t.register('Machine Owner');
  b = await t.register('Other User');
});
after(() => t.stop());

describe('machines CRUD', () => {
  let id;

  test('create with validation', async () => {
    await t.api.post('/api/machines').send(lathe).expect(401);
    const bad = await t.api
      .post('/api/machines')
      .set(a.auth)
      .send({ category: 'spaceship', manufacturer: '', model: 'X' })
      .expect(400);
    const fields = bad.body.details.map((d) => d.field);
    assert.ok(fields.includes('category') && fields.includes('manufacturer'));
    await t.api
      .post('/api/machines')
      .set(a.auth)
      .send({ category: 'other', manufacturer: 'Acme', model: 'Z1' })
      .expect(400); // "other" needs a custom category
    await t.api
      .post('/api/machines')
      .set(a.auth)
      .send({ ...lathe, owner: b.user.id })
      .expect(400); // owner cannot be chosen by the client
    const res = await t.api.post('/api/machines').set(a.auth).send(lathe).expect(201);
    id = res.body.data.machine.id;
    assert.equal(res.body.data.machine.model, 'VL-200');
  });

  test('read, update and list with filters', async () => {
    await t.api
      .post('/api/machines')
      .set(a.auth)
      .send({ category: 'pump', manufacturer: 'Aqua', model: 'P-10' })
      .expect(201);
    const one = await t.api.get(`/api/machines/${id}`).set(a.auth).expect(200);
    assert.equal(one.body.data.machine.name, 'Bay 3');
    const upd = await t.api
      .put(`/api/machines/${id}`)
      .set(a.auth)
      .send({ ageYears: 6, name: null })
      .expect(200);
    assert.equal(upd.body.data.machine.ageYears, 6);
    assert.equal(upd.body.data.machine.name, undefined); // null clears
    await t.api.put(`/api/machines/${id}`).set(a.auth).send({}).expect(400);

    const all = await t.api.get('/api/machines').set(a.auth).expect(200);
    assert.equal(all.body.data.pagination.total, 2);
    const pumps = await t.api.get('/api/machines?category=pump').set(a.auth).expect(200);
    assert.deepEqual(
      pumps.body.data.machines.map((m) => m.model),
      ['P-10'],
    );
    const search = await t.api.get('/api/machines?search=vortex').set(a.auth).expect(200);
    assert.equal(search.body.data.machines.length, 1);
    await t.api.get('/api/machines?limit=500').set(a.auth).expect(400);
  });

  test("another user's machine is invisible (404, not 403)", async () => {
    await t.api.get(`/api/machines/${id}`).set(b.auth).expect(404);
    await t.api.put(`/api/machines/${id}`).set(b.auth).send({ ageYears: 1 }).expect(404);
    await t.api.delete(`/api/machines/${id}`).set(b.auth).expect(404);
    const list = await t.api.get('/api/machines').set(b.auth).expect(200);
    assert.equal(list.body.data.pagination.total, 0);
    await t.api.get('/api/machines/not-an-id').set(a.auth).expect(400);
  });

  test('delete unlinks sessions instead of deleting them', async () => {
    const { TroubleshootingSession } = t.models;
    await TroubleshootingSession.create({
      owner: a.user.id,
      machine: id,
      machineSnapshot: lathe,
      problemDescription: 'Spindle overheats',
      status: 'completed',
    });
    const res = await t.api.delete(`/api/machines/${id}`).set(a.auth).expect(200);
    assert.equal(res.body.data.unlinkedSessions, 1);
    const session = await TroubleshootingSession.findOne({ owner: a.user.id });
    assert.equal(session.machine, undefined);
    assert.equal(session.machineSnapshot.model, 'VL-200'); // the history keeps the snapshot
  });
});

describe('dashboard', () => {
  test('stats are scoped to the signed-in user', async () => {
    const res = await t.api.get('/api/dashboard/stats?days=7').set(a.auth).expect(200);
    const { totals, charts, feedback } = res.body.data;
    assert.equal(totals.sessions, 1);
    assert.equal(totals.machinesRegistered, 1);
    assert.equal(charts.sessionsOverTime.length, 7);
    assert.equal(feedback.total, 0);
    const other = await t.api.get('/api/dashboard/stats').set(b.auth).expect(200);
    assert.equal(other.body.data.totals.sessions, 0);
    await t.api.get('/api/dashboard/stats?days=1000').set(a.auth).expect(400);
  });
});
