import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { usePermission } from './permissions/PermissionContext';
import { useAuth } from './auth/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { EXTRA_QUICK_ITEMS, NAV_ITEMS } from './components/layout/navItems';
import CustomersPage from './pages/customers/CustomersPage';
import CustomerFormPage from './pages/customers/CustomerFormPage';
import CustomerDetailPage from './pages/customers/CustomerDetailPage';
import PaymentCollectPage from './pages/payments/PaymentCollectPage';
import PaymentRequestPage from './pages/payments/PaymentRequestPage';
import QuickPayPage from './pages/payments/QuickPayPage';
import PublicPayPage from './pages/payments/PublicPayPage';
import { PaymentResultOverlay } from './components/payments/PaymentResultOverlay';
import TransactionsPage from './pages/transactions/TransactionsPage';
import TransactionDetailPage from './pages/transactions/TransactionDetailPage';
import PaymentRequestsPage from './pages/payment-requests/PaymentRequestsPage';
import LoginPage from './pages/login/LoginPage';
import ModulesPage from './pages/modules/ModulesPage';
import OverviewPage from './pages/overview/OverviewPage';
import ProfilePage from './pages/profile/ProfilePage';
import InstallmentPriorityPage from './pages/profile/InstallmentPriorityPage';
import StatisticsPage from './pages/reports/StatisticsPage';
import CollectionReportPage from './pages/reports/CollectionReportPage';
import CustomerCollectionReportPage from './pages/reports/CustomerCollectionReportPage';
import CardCollectionReportPage from './pages/reports/CardCollectionReportPage';
import BankCollectionReportPage from './pages/reports/BankCollectionReportPage';
import SendHistoryPage from './pages/reports/SendHistoryPage';
import ReportsLayout from './pages/reports/ReportsLayout';
import DefinitionsLayout from './pages/definitions/DefinitionsLayout';
import CurrenciesPage from './pages/definitions/CurrenciesPage';
import AccountTypesPage from './pages/definitions/AccountTypesPage';
import BranchesPage from './pages/definitions/BranchesPage';
import BanksPage from './pages/definitions/BanksPage';
import ApiSettingsPage from './pages/definitions/ApiSettingsPage';
import ContractsPage from './pages/definitions/ContractsPage';
import PosKartLayout from './pages/definitions/PosKartLayout';
import VirtualPosPage from './pages/definitions/VirtualPosPage';
import CommonVirtualPosPage from './pages/definitions/CommonVirtualPosPage';
import BankCardAgreementPage from './pages/definitions/BankCardAgreementPage';
import CustomerCardAgreementPage from './pages/definitions/CustomerCardAgreementPage';
import CardAgreementsPage from './pages/definitions/CardAgreementsPage';
import CardAgreementDetailPage from './pages/definitions/CardAgreementDetailPage';
import CardTypesPage from './pages/definitions/CardTypesPage';
import CardKindsPage from './pages/definitions/CardKindsPage';
import CardBrandsPage from './pages/definitions/CardBrandsPage';
import SettingsLayout from './pages/settings/SettingsLayout';
import GeneralSettingsPage from './pages/settings/GeneralSettingsPage';
import PersonalSettingsPage from './pages/settings/PersonalSettingsPage';
import ContactSettingsPage from './pages/settings/ContactSettingsPage';
import DefaultsSettingsPage from './pages/settings/DefaultsSettingsPage';
import EmailSettingsPage from './pages/settings/EmailSettingsPage';
import SmsSettingsPage from './pages/settings/SmsSettingsPage';
import WhatsappSettingsPage from './pages/settings/WhatsappSettingsPage';
import PaymentPageSettingsPage from './pages/settings/PaymentPageSettingsPage';
import DekontSettingsPage from './pages/settings/DekontSettingsPage';
import TemplateVariablesPage from './pages/settings/TemplateVariablesPage';
import ErpSettingsPage from './pages/settings/ErpSettingsPage';
import LicenseSettingsPage from './pages/settings/LicenseSettingsPage';
import RolesPage from './pages/roles/RolesPage';
import UserDetailPage from './pages/users/UserDetailPage';
import UsersPage from './pages/users/UsersPage';
import LogsPage from './pages/logs/LogsPage';
import SystemResetPage from './pages/system-reset/SystemResetPage';
import VersionsPage from './pages/versions/VersionsPage';
import { getDefaultLandingPath } from './pages/settings/defaultsStore';
import { DEFINITIONS_SUBNAV } from './pages/definitions/currencyTypes';
import { POS_KART_SUBNAV } from './pages/definitions/PosKartLayout';
import { REPORT_SUBNAV } from './pages/reports/statisticsTypes';
import { SETTINGS_SUBNAV } from './pages/settings/mockSettings';

function FirstPermittedSectionPage({ paths }: { paths: readonly string[] }) {
  const { canViewNavItem, rolesLoading, permPagesReady } = usePermission();
  if (rolesLoading || !permPagesReady) return null;
  const first = paths.find((path) => canViewNavItem(path));
  return <Navigate to={first || '/profil'} replace />;
}

const DEFINITION_PATHS = DEFINITIONS_SUBNAV.flatMap((tab) =>
  tab.to === '/tanimlamalar/pos-kart' ? POS_KART_SUBNAV.map((item) => item.to) : [tab.to],
);

function Protected({ children }: { children: ReactNode }) {
  const { token, booting } = useAuth();
  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center text-[var(--panel-muted)]">
        Yükleniyor…
      </div>
    );
  }
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { token, booting } = useAuth();
  const { canViewNavItem, rolesLoading, permPagesReady } = usePermission();
  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center text-[var(--panel-muted)]">
        Yükleniyor…
      </div>
    );
  }
  if (token) {
    if (rolesLoading || !permPagesReady) return null;
    const first = [...NAV_ITEMS.slice(1), ...EXTRA_QUICK_ITEMS]
      .find((item) => canViewNavItem(item.to));
    const landing = canViewNavItem('/') ? getDefaultLandingPath() : first?.to || '/profil';
    return <Navigate to={landing} replace />;
  }
  return children;
}

export default function App() {
  return (
    <>
    <PaymentResultOverlay />
    <Routes>
      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />

      <Route
        element={
          <Protected>
            <AppShell />
          </Protected>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="profil" element={<ProfilePage />} />
        <Route path="musteriler" element={<CustomersPage />} />
        <Route path="musteriler/yeni" element={<CustomerFormPage />} />
        <Route path="musteriler/:id/odeme-al" element={<PaymentCollectPage />} />
        <Route path="musteriler/:id/odeme-istegi" element={<PaymentRequestPage />} />
        <Route path="musteriler/:id" element={<CustomerDetailPage />} />
        <Route path="hareketler" element={<TransactionsPage />} />
        <Route path="hareketler/:id" element={<TransactionDetailPage />} />
        <Route path="odeme-istekleri" element={<PaymentRequestsPage />} />
        <Route path="odeme-istekleri/yeni" element={<PaymentRequestPage forPanel />} />
        <Route path="odeme-istekleri/:reqId/duzenle" element={<PaymentRequestPage />} />
        <Route path="hizli-odeme" element={<QuickPayPage />} />
        <Route path="raporlar" element={<ReportsLayout />}>
          <Route index element={<FirstPermittedSectionPage paths={REPORT_SUBNAV.map((item) => item.to)} />} />
          <Route path="istatistikler" element={<StatisticsPage />} />
          <Route path="tahsilat-raporu" element={<CollectionReportPage />} />
          <Route path="musteri-tahsilat-raporu" element={<CustomerCollectionReportPage />} />
          <Route path="musteri-kart-tahsilat" element={<CardCollectionReportPage />} />
          <Route path="banka-tahsilat-raporu" element={<BankCollectionReportPage />} />
          <Route path="gonderim-gecmisi" element={<SendHistoryPage />} />
        </Route>
        <Route path="tanimlamalar" element={<DefinitionsLayout />}>
          <Route index element={<FirstPermittedSectionPage paths={DEFINITION_PATHS} />} />
          <Route path="para-birimleri" element={<CurrenciesPage />} />
          <Route path="cari-tipleri" element={<AccountTypesPage />} />
          <Route path="subeler" element={<BranchesPage />} />
          <Route path="bankalar" element={<BanksPage />} />
          <Route path="pos-kart" element={<PosKartLayout />}>
            <Route index element={<FirstPermittedSectionPage paths={POS_KART_SUBNAV.map((item) => item.to)} />} />
            <Route path="sanal-pos" element={<VirtualPosPage />} />
            <Route path="sanal-pos/:id/banka-anlasma" element={<BankCardAgreementPage />} />
            <Route path="sanal-pos/:id/musteri-anlasma" element={<CustomerCardAgreementPage />} />
            <Route path="ortak-sanal-pos" element={<CommonVirtualPosPage />} />
            <Route path="anlasmalar" element={<CardAgreementsPage />} />
            <Route path="anlasmalar/:id" element={<CardAgreementDetailPage />} />
            <Route path="tipler" element={<CardTypesPage />} />
            <Route path="turler" element={<CardKindsPage />} />
            <Route path="markalar" element={<CardBrandsPage />} />
          </Route>
          <Route path="sozlesmeler" element={<ContractsPage />} />
          <Route path="api-ayarlari" element={<ApiSettingsPage />} />
        </Route>
        <Route path="ayarlar" element={<SettingsLayout />}>
          <Route index element={<FirstPermittedSectionPage paths={SETTINGS_SUBNAV.map((item) => item.to)} />} />
          <Route path="genel" element={<GeneralSettingsPage />} />
          <Route path="kisisel" element={<PersonalSettingsPage />} />
          <Route path="iletisim" element={<ContactSettingsPage />} />
          <Route path="varsayilanlar" element={<DefaultsSettingsPage />} />
          <Route path="e-posta" element={<EmailSettingsPage />} />
          <Route path="sms" element={<SmsSettingsPage />} />
          <Route path="whatsapp" element={<WhatsappSettingsPage />} />
          <Route path="odeme-sayfasi" element={<PaymentPageSettingsPage />} />
          <Route path="dekont" element={<DekontSettingsPage />} />
          <Route path="sablon-degiskenleri" element={<TemplateVariablesPage />} />
          <Route path="erp" element={<ErpSettingsPage />} />
          <Route path="lisans" element={<LicenseSettingsPage />} />
          {/* Bilinmeyen ayarlar alt yolu → özet değil, genel ayarlar */}
          <Route path="*" element={<Navigate to="genel" replace />} />
        </Route>
        <Route path="moduller" element={<ModulesPage />} />
        <Route path="roller" element={<RolesPage />} />
        <Route path="kullanicilar" element={<UsersPage />} />
        <Route path="kullanicilar/:id" element={<UserDetailPage />} />
        <Route path="surum-gecmisi" element={<VersionsPage />} />
        <Route path="log-kayitlari" element={<LogsPage />} />
        <Route path="sistem-sifirlama" element={<SystemResetPage />} />
        <Route path="siralama" element={<InstallmentPriorityPage />} />
      </Route>

      <Route path="/pay/:token" element={<PublicPayPage />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
