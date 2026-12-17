import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authRouter } from './routes/auth.js';
import { modulesRouter } from './routes/modules.js';
import { rolesRouter } from './routes/roles.js';
import { usersRouter } from './routes/users.js';
import { versionsRouter } from './routes/versions.js';
import { logsRouter } from './routes/logs.js';
import { systemResetRouter } from './routes/systemReset.js';
import { overviewRouter } from './routes/overview.js';
import { statisticsRouter } from './routes/statistics.js';
import { reportsRouter } from './routes/reports.js';
import { settingsRouter } from './routes/settings.js';
import { customersRouter } from './routes/customers.js';
import { currenciesRouter } from './routes/currencies.js';
import { accountTypesRouter } from './routes/accountTypes.js';
import { branchesRouter } from './routes/branches.js';
import { banksRouter } from './routes/banks.js';
import { virtualPosRouter } from './routes/virtualPos.js';
import { commonVirtualPosRouter } from './routes/commonVirtualPos.js';
import { cardTypesRouter, cardKindsRouter, cardBrandsRouter } from './routes/cardDefs.js';
import { cardAgreementsRouter } from './routes/cardAgreements.js';
import { contractsRouter } from './routes/contracts.js';
import { binsRouter } from './routes/bins.js';
import { locationsRouter } from './routes/locations.js';
import { taxOfficesRouter } from './routes/taxOffices.js';
import { paymentsRouter } from './routes/payments.js';
import { paymentsCallbackRouter } from './routes/paymentsCallback.js';
import { paymentRequestsRouter } from './routes/paymentRequests.js';
import { payPublicRouter } from './routes/payPublic.js';
import { webhooksWhatsappRouter } from './routes/webhooksWhatsapp.js';
import { supportRouter } from './routes/support.js';
import { adminLicenseRouter, licenseGuard, publicLicenseRouter } from './routes/license.js';
import { sendError } from './utils/response.js';
import { UPLOADS_ROOT } from './services/settingsService.js';
import { ensureSchema } from './lib/ensureSchema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3010);

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true }));

// Canlıda Vite build çıktısı public/ altında servis edilir
const publicDir = path.resolve(__dirname, '../public');
app.use(express.static(publicDir));
// Logo / favicon yüklemeleri (deploy rebuild’den bağımsız)
app.use('/uploads', express.static(UPLOADS_ROOT));

app.get('/api/health', (_req, res) => {
  res.json({ success: true, data: { ok: true, service: 'anypay-tahsilat' } });
});

// Lisans: durum/aktivasyon uçları korumadan önce; ardından /api altı lisans koruması
app.use('/api/public/license', publicLicenseRouter);
app.use('/api', licenseGuard);
app.use('/api/license', adminLicenseRouter);

app.use('/api/auth', authRouter);
app.use('/api/modules', modulesRouter);
app.use('/api/roles', rolesRouter);
app.use('/api/users', usersRouter);
app.use('/api/versions', versionsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/system-reset', systemResetRouter);
app.use('/api/overview', overviewRouter);
app.use('/api/statistics', statisticsRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/customers', customersRouter);
app.use('/api/currencies', currenciesRouter);
app.use('/api/account-types', accountTypesRouter);
app.use('/api/branches', branchesRouter);
app.use('/api/banks', banksRouter);
app.use('/api/virtual-pos', virtualPosRouter);
app.use('/api/common-virtual-pos', commonVirtualPosRouter);
app.use('/api/card-types', cardTypesRouter);
app.use('/api/card-kinds', cardKindsRouter);
app.use('/api/card-brands', cardBrandsRouter);
app.use('/api/card-agreements', cardAgreementsRouter);
app.use('/api/contracts', contractsRouter);
app.use('/api/bins', binsRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/tax-offices', taxOfficesRouter);
app.use('/api/payments/3d', paymentsCallbackRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/payment-requests', paymentRequestsRouter);
app.use('/api/pay', payPublicRouter);
app.use('/api/webhooks/whatsapp', webhooksWhatsappRouter);
app.use('/api/support', supportRouter);

// SPA fallback (API dışı yollar)
app.get(/^(?!\/api).*/, (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'), (err) => {
    if (err) sendError(res, 404, 'Arayüz henüz derlenmemiş');
  });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  sendError(res, 500, 'Sunucu hatası');
});

void ensureSchema()
  .catch((err) => console.warn('[schema] ensure failed', err))
  .finally(() => {
    app.listen(port, () => {
      console.log(`API dinleniyor: http://127.0.0.1:${port}`);
    });
    void import('./services/paymentReminderService.js')
      .then(({ startPaymentReminderScheduler }) => startPaymentReminderScheduler())
      .catch((err) => console.warn('[reminder] scheduler start failed', err));
    void import('./services/currenciesService.js')
      .then(({ startCurrencyRateScheduler }) => startCurrencyRateScheduler())
      .catch((err) => console.warn('[currency-auto] scheduler start failed', err));
  });
