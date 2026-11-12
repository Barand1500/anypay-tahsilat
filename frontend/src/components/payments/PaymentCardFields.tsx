import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { TextInput } from '../ui/TextInput';
import { AnimatedPayCard } from './AnimatedPayCard';
import { formatCardHolderName, isValidTurkishIdentityNo, type BankInfo } from '../../pages/payments/mockBanks';
import {
  getStoredCardDesign,
  type CardDesignId,
} from '../../pages/settings/personalPrefs';
import { formatPhoneLive, normalizePhoneInput } from '../../pages/customers/mockCustomers';

type Errors = Partial<{
  holder: string;
  tc: string;
  phone: string;
  card: string;
  expiry: string;
  cvc: string;
}>;

type Props = {
  holder: string;
  tc: string;
  tcOk?: boolean;
  tcFaulty?: boolean;
  phone: string;
  card: string;
  expiry: string;
  cvc: string;
  errors: Errors;
  bank: BankInfo | null;
  cardFaulty?: boolean;
  cardOk?: boolean;
  expiryOk?: boolean;
  expiryFaulty?: boolean;
  cvcOk?: boolean;
  cvcFaulty?: boolean;
  onHolder: (v: string) => void;
  onTc: (v: string) => void;
  onTcBlur?: () => void;
  onPhone: (v: string) => void;
  onCard: (v: string) => void;
  onExpiry: (v: string) => void;
  onCvc: (v: string) => void;
  onCardBlur?: () => void;
  onExpiryBlur?: () => void;
  onCvcBlur?: () => void;
  /** Üst başlık metni (SectionHead yoksa) */
  title?: string;
  SectionHead?: (props: { children: ReactNode }) => ReactNode;
  /** Sade modda başlık metni */
  heading?: string;
};

function subscribeCardDesign(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === 'anypay_tahsilat_card_design') cb();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener('anypay-card-design', cb);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('anypay-card-design', cb);
  };
}

function readCardDesign(): CardDesignId {
  return getStoredCardDesign();
}

export function notifyCardDesignChange() {
  window.dispatchEvent(new Event('anypay-card-design'));
}

function CheckIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path
        d="M5 13l4 4L19 7"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function XIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FaultBadge() {
  return (
    <span
      className="inline-flex items-center justify-center rounded-md bg-rose-500/15 p-1 text-rose-500"
      title="Hatalı"
      aria-label="Hatalı"
    >
      <XIcon />
    </span>
  );
}

function OkBadge() {
  return (
    <span
      className="inline-flex items-center justify-center rounded-md bg-emerald-500/15 p-1 text-emerald-600 dark:text-emerald-400"
      title="Geçerli"
      aria-label="Geçerli"
    >
      <CheckIcon />
    </span>
  );
}

function NoBadge() {
  return (
    <span
      className="inline-flex items-center justify-center rounded-md bg-rose-500/15 p-1 text-rose-500"
      title="Geçersiz"
      aria-label="Geçersiz"
    >
      <XIcon />
    </span>
  );
}

/**
 * Ödeme kart alanları — kişisel tercihe göre sade form veya 3D kart.
 * Ana grid genişliğini bozmaz.
 */
export function PaymentCardFields(props: Props) {
  const design = useSyncExternalStore(subscribeCardDesign, readCardDesign, () => 'plain');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [tcTouched, setTcTouched] = useState(false);
  const phoneDigits = normalizePhoneInput(props.phone);
  const phoneFaulty = (phoneTouched || Boolean(props.errors.phone)) && phoneDigits.length !== 10;
  const phoneOk = phoneDigits.length === 10 && !props.errors.phone;
  const tcValid = isValidTurkishIdentityNo(props.tc);
  const tcFaulty = props.tcFaulty ?? ((tcTouched || Boolean(props.errors.tc)) && props.tc.length > 0 && !tcValid);
  const tcOk = props.tcOk ?? (tcValid && !props.errors.tc);
  const Head = props.SectionHead;

  function onPhoneChange(value: string) {
    setPhoneTouched(true);
    props.onPhone(value);
  }

  if (design === 'animated') {
    return (
      <div className="flex flex-col gap-3">
        {Head ? <Head>{props.heading || 'Kredi kartı'}</Head> : null}
        {props.title && !Head ? (
          <p className="text-sm font-bold text-[var(--panel-ink)]">{props.title}</p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <TextInput
            data-km-jump
            label="T.C. Kimlik"
            value={props.tc}
            error={props.errors.tc}
            onChange={(e) => { setTcTouched(true); props.onTc(e.target.value); }}
            onBlur={() => { setTcTouched(true); props.onTcBlur?.(); }}
            inputMode="numeric"
            maxLength={11}
            className="!h-10 !pb-1 !pt-3.5 !pr-16 font-mono text-xs tabular-nums"
            endAdornment={tcFaulty ? <NoBadge /> : tcOk ? <OkBadge /> : null}
          />
          <TextInput
            data-km-jump
            label="Telefon *"
            value={formatPhoneLive(phoneDigits)}
            error={props.errors.phone}
            onChange={(e) => onPhoneChange(e.target.value)}
            onBlur={() => setPhoneTouched(true)}
            inputMode="tel"
            className="!h-10 !pb-1 !pt-3.5 !pr-16 font-mono text-xs tabular-nums"
            endAdornment={phoneFaulty ? <NoBadge /> : phoneOk ? <OkBadge /> : null}
          />
        </div>

        <AnimatedPayCard
          values={{
            holder: props.holder,
            card: props.card,
            expiry: props.expiry,
            cvc: props.cvc,
          }}
          errors={{
            holder: props.errors.holder,
            card: props.errors.card,
            expiry: props.errors.expiry,
            cvc: props.errors.cvc,
          }}
          bank={props.bank}
          cardFaulty={props.cardFaulty}
          cardOk={props.cardOk}
          expiryOk={props.expiryOk}
          expiryFaulty={props.expiryFaulty}
          cvcOk={props.cvcOk}
          cvcFaulty={props.cvcFaulty}
          onHolder={(v) => props.onHolder(formatCardHolderName(v))}
          onCard={props.onCard}
          onExpiry={props.onExpiry}
          onCvc={props.onCvc}
          onCvcBlur={props.onCvcBlur}
          onCardBlur={props.onCardBlur}
          onExpiryBlur={props.onExpiryBlur}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {Head ? <Head>{props.heading || 'Kredi kartı'}</Head> : null}
      {props.title && !Head ? (
        <p className="text-sm font-bold text-[var(--panel-ink)]">{props.title}</p>
      ) : null}
      <TextInput
        data-km-jump
        label="Ad Soyad *"
        value={props.holder}
        error={props.errors.holder}
        onChange={(e) => props.onHolder(formatCardHolderName(e.target.value))}
        autoComplete="cc-name"
        placeholder="Kart üzerindeki ad soyad"
        className="!uppercase tracking-wide"
      />
      <TextInput
        data-km-jump
        label="T.C. Kimlik No"
        value={props.tc}
        error={props.errors.tc}
        onChange={(e) => { setTcTouched(true); props.onTc(e.target.value); }}
        onBlur={() => { setTcTouched(true); props.onTcBlur?.(); }}
        inputMode="numeric"
        maxLength={11}
        className="!pr-16 font-mono tabular-nums"
        endAdornment={tcFaulty ? <NoBadge /> : tcOk ? <OkBadge /> : null}
      />
      <TextInput
        data-km-jump
        label="Telefon No *"
        value={formatPhoneLive(phoneDigits)}
        error={props.errors.phone}
        onChange={(e) => onPhoneChange(e.target.value)}
        onBlur={() => setPhoneTouched(true)}
        inputMode="tel"
        className="!pr-20 font-mono tabular-nums"
        endAdornment={phoneFaulty ? <NoBadge /> : phoneOk ? <OkBadge /> : null}
      />
      <div>
        <TextInput
          data-km-jump
          label="Kart No *"
          value={props.card}
          error={props.errors.card}
          onChange={(e) => props.onCard(e.target.value)}
          onBlur={props.onCardBlur}
          inputMode="numeric"
          autoComplete="cc-number"
          className="!pr-[8.5rem] font-mono tabular-nums"
          endAdornment={
            <span className="flex items-center gap-2">
              {/* Banka logosu her zaman görünür; ✓ / ✕ işareti logonun yanında */}
              {props.bank?.logo ? (
                <img
                  src={props.bank.logo}
                  alt=""
                  title={props.bank.name}
                  className="h-7 w-auto max-w-[80px] object-contain"
                />
              ) : props.bank ? (
                <span
                  title={props.bank.name}
                  className="max-w-[5.5rem] truncate rounded-md bg-[var(--panel-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--panel-ink)]"
                >
                  {props.bank.name}
                </span>
              ) : !props.cardFaulty && !props.cardOk ? (
                <span className="rounded-md bg-[var(--panel-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--panel-muted)]">
                  BIN
                </span>
              ) : null}
              {props.cardFaulty ? <FaultBadge /> : props.cardOk ? <OkBadge /> : null}
            </span>
          }
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextInput
          data-km-jump
          label="Son Kullanım *"
          value={props.expiry}
          error={props.errors.expiry}
          onChange={(e) => props.onExpiry(e.target.value)}
          onBlur={props.onExpiryBlur}
          inputMode="numeric"
          autoComplete="cc-exp"
          className="!pr-20 font-mono tabular-nums"
          endAdornment={props.expiryFaulty ? <FaultBadge /> : props.expiryOk ? <OkBadge /> : null}
        />
        <TextInput
          data-km-jump
          label="CVC *"
          value={props.cvc}
          error={props.errors.cvc}
          onChange={(e) => props.onCvc(e.target.value)}
          inputMode="numeric"
          className="!pr-20 font-mono tabular-nums"
          onBlur={props.onCvcBlur}
          endAdornment={props.cvcFaulty ? <NoBadge /> : props.cvcOk ? <OkBadge /> : null}
        />
      </div>
    </div>
  );
}
