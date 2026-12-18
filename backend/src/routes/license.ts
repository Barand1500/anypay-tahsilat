import { Router, type Request } from 'express';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { requireAdminRole } from '../middleware/permissions.js';
import { createRateLimiter, rateLimitIp } from '../middleware/rateLimit.js';
import { createLicenseGuard, publicLicenseStatus, type LicenseActionResult } from '../lib/license/licenseCore.js';
import { licenseAdminInfo, licenseManager } from '../services/licenseService.js';
import { writePanelLog } from '../services/logsService.js';
import type { Response } from 'express';

const MIN = 60_000;

const refreshLimit = createRateLimiter({
  name: 'license-refresh', windowMs: 1 * MIN, max: 10, key: rateLimitIp,
  message: 'Çok sık kontrol edildi. Lütfen biraz sonra tekrar deneyin.',
});
const activateLimit = createRateLimiter({
  name: 'license-activate', windowMs: 10 * MIN, max: 10, key: rateLimitIp,
});

function sendResult(res: Response, result: LicenseActionResult, okMessage: string) {
  if (result.ok) {
    res.json({ success: true, message: okMessage, data: publicLicenseStatus(result.status) });
    return;
  }
  res.status(result.httpStatus).json({
    success: false,
    code: result.code,
    message: result.message,
    details: publicLicenseStatus(result.status),
  });
}

/** /api/public/license — oturumsuz, lisans korumasından muaf */
export const publicLicenseRouter = Router();

publicLicenseRouter.get('/', async (req, res) => {
  res.json({ success: true, data: publicLicenseStatus(await licenseManager.statusFor(rateLimitIp(req))) });
});

publicLicenseRouter.post('/refresh', refreshLimit, async (req, res) => {
  res.json({ success: true, data: publicLicenseStatus(await licenseManager.statusFor(rateLimitIp(req), true)) });
});

publicLicenseRouter.post('/activate', activateLimit, async (req, res) => {
  const result = await licenseManager.activate(req.body?.expectedKey, rateLimitIp(req));
  if (result.ok) await writePanelLog(null, 'Lisans anahtarı kilit ekranından doğrulanıp etkinleştirildi');
  sendResult(res, result, 'Lisans doğrulandı ve etkinleştirildi');
});

/** /api/license — yalnızca yönetici */
export const adminLicenseRouter = Router();
adminLicenseRouter.use(requireAuth, requireAdminRole);

adminLicenseRouter.get('/info', async (_req, res) => {
  res.json({ success: true, data: await licenseAdminInfo() });
});

adminLicenseRouter.put('/info', activateLimit, async (req: AuthedRequest, res) => {
  const result = await licenseManager.updateKey(req.body?.expectedKey, rateLimitIp(req));
  if (!result.ok) {
    sendResult(res, result, '');
    return;
  }
  await writePanelLog(req.auth?.sub, 'Lisans anahtarı güncellendi ve doğrulandı');
  res.json({ success: true, message: 'Lisans doğrulandı ve kaydedildi', data: await licenseAdminInfo() });
});

/**
 * /api altındaki tüm rotaları korur. Muaf: healthcheck, /public/license*,
 * banka 3D geri dönüşleri ve WhatsApp webhook'u (sunucudan sunucuya gelen istekler).
 * /uploads ve arayüz dosyaları /api altında olmadığından etkilenmez.
 */
const EXEMPT_PREFIXES = ['/public/license', '/payments/3d', '/webhooks/whatsapp'];

export const licenseGuard = createLicenseGuard(
  licenseManager,
  (req) => {
    const p = (req as Request).path || '/';
    if (p === '/health') return true;
    return EXEMPT_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
  },
  // nginx arkasında gerçek istemci IP'si (X-Real-IP / X-Forwarded-For son değer)
  (req) => rateLimitIp(req as Request),
);
