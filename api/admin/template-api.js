'use strict';

const { sendJson, readJsonBody, clientIp, requireMethod, handleError, HttpError } = require('../../lib/http');
const { requireSession, requireCsrf } = require('../../lib/auth');
const store = require('../../lib/admin-store');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!requireMethod(req, res, ['GET', 'POST'])) {
    return;
  }

  const session = requireSession(req, res);
  if (!session) {
    return;
  }

  const ip = clientIp(req);

  try {
    if (req.method === 'GET') {
      const items = await store.listTemplates();
      const kataData = await store.getTemplateConfig();
      sendJson(res, 200, { ok: true, items, kata_data: kataData });
      return;
    }

    if (!requireCsrf(req, res, session)) {
      return;
    }

    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action.trim().slice(0, 30) : 'save';

    if (action === 'delete') {
      const id = typeof body.id === 'string' ? body.id.trim().slice(0, 120) : '';
      if (id === '') {
        throw new HttpError(422, 'ID wajib diisi.');
      }
      await store.deleteTemplate(id);
      await store.audit(session.u, ip, 'template_hapus', id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'approve' || action === 'draft') {
      const id = typeof body.id === 'string' ? body.id.trim().slice(0, 120) : '';
      if (id === '') {
        throw new HttpError(422, 'ID wajib diisi.');
      }
      const status = action === 'approve' ? 'approved' : 'draft';
      await store.setTemplateStatus(id, status);
      await store.audit(session.u, ip, 'template_status', id + ' -> ' + status);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'save') {
      const id = await store.saveTemplate(body.item);
      const status = body.item && typeof body.item.status === 'string' ? body.item.status : 'draft';
      await store.audit(session.u, ip, 'template_simpan', id + ' (' + status + ')');
      sendJson(res, 200, { ok: true, id });
      return;
    }

    sendJson(res, 400, { ok: false, error: 'Aksi tidak dikenal.' });
  } catch (error) {
    handleError(res, error);
  }
};
