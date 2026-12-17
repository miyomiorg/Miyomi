import { useRef, useState, type ElementType } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Heart,
  ExternalLink,
  Wallet,
  CreditCard,
  DollarSign,
  Star,
  Globe2,
  Users,
  Gift,
  X,
  Copy,
  Check,
  Mail,
  Phone,
  Hash,
} from 'lucide-react';
import { m as motion } from 'motion/react';
import { useDonations } from '../hooks/useDonations';
import { useSupportersLeaderboard } from '../hooks/useSupportersLeaderboard';
import { useThemeEngineContext } from '../hooks/useThemeEngine';
import { useTheme } from '../components/ThemeProvider';
import { SupportersLeaderboard } from '../components/supporters/SupportersLeaderboard';
import { BackToTopButton } from '../components/BackToTopButton';
import type { PaymentMethod, TransparencyItem } from '@/types/donations';
import styles from './DonatePage.module.css';

const DISCORD_URL = 'https://discord.gg/hfYtH9hrRm';
const REWARD_METHOD_ID = 'contact_team';
const RECEIPT_DESCRIPTION = 'Send me your donation receipt';
const RECEIPT_INSTRUCTIONS = 'I handle reward claims personally. Send me your donation receipt in a Discord DM or by email, with the payment method and amount visible. That helps me match your donation, especially if you paid through PayPal or GCash.';
const LEGACY_RECEIPT_INSTRUCTIONS = 'Thank you so much for supporting miyomi.app! Your generosity keeps everything running and growing. Once your donation is complete, please reach out to us on Discord or send us an email with your transaction receipt or confirmation details. As a token of our appreciation, we will verify your support and deliver your exclusive supporter gift right away!';

function usesLegacyReceiptInstructions(method: PaymentMethod) {
  return method.id === REWARD_METHOD_ID &&
    method.details?.instructions?.replace(/\s+/g, ' ').trim() === LEGACY_RECEIPT_INSTRUCTIONS;
}

function webUrl(value?: string) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/* ───── helper: pick icon by hint ───── */
function PaymentIcon({ hint }: { hint: PaymentMethod['iconHint'] }) {
  const cls = 'w-5 h-5';

  // Custom logos for popular methods
  if (hint === 'paypal') return <img src="https://upload.wikimedia.org/wikipedia/commons/b/b7/PayPal_Logo_Icon_2014.svg" className="w-5 h-5 object-contain" alt="PayPal" />;
  if (hint === 'bitcoin' || hint === 'crypto') return <img src="https://upload.wikimedia.org/wikipedia/commons/4/46/Bitcoin.svg" className="w-5 h-5 object-contain" alt="Bitcoin" />;
  if (hint === 'usdt') return <img src="https://cryptologos.cc/logos/tether-usdt-logo.svg" className="w-5 h-5 object-contain" alt="USDT" />;
  if (hint === 'gcash') return (
    <div className="w-5 h-5 overflow-hidden flex items-center justify-start shrink-0">
      <img src="https://upload.wikimedia.org/wikipedia/commons/5/52/GCash_logo.svg" className="h-5 max-w-none" alt="GCash" />
    </div>
  );
  if (hint === 'kofi' || hint === 'buymeacoffee') return <img src="https://storage.ko-fi.com/cdn/brandasset/v2/kofi_symbol.png" className="w-5 h-5 object-contain" alt="Ko-fi" />;
  if (hint === 'binance') return (
    <svg viewBox="0 0 24 24" className={cls} fill="#f0b90b" aria-hidden="true">
      <path d="M16.624 13.9202l2.7175 2.7154-7.353 7.353-7.353-7.352 2.7175-2.7164 4.6355 4.6595 4.6356-4.6595zm4.6366-4.6366L24 12l-2.7154 2.7164L18.5682 12l2.6924-2.7164zm-9.272.001l2.7163 2.6914-2.7164 2.7174v-.001L9.2721 12l2.7164-2.7154zm-9.2722-.001L5.4088 12l-2.6914 2.6924L0 12l2.7164-2.7164zM11.9885.0115l7.353 7.329-2.7174 2.7154-4.6356-4.6356-4.6355 4.6595-2.7174-2.7164 7.353-7.353z" />
    </svg>
  );

  switch (hint) {
    case 'patreon':
      return <Star className={cls} />;
    case 'stripe':
      return <CreditCard className={cls} />;
    case 'bank':
      return <Wallet className={cls} />;
    case 'contact':
      return <Gift className={cls} />;
    default:
      return <DollarSign className={cls} />;
  }
}
/* ───── Copyable Field ───── */
function CopyableField({ label, value, icon: Icon }: { label: string; value: string; icon: ElementType }) {
  const [copyStatus, setCopyStatus] = useState('');
  if (!value) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus('Copied to clipboard.');
    } catch {
      setCopyStatus('Copy unavailable. Select the value to copy it.');
    }
  };

  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-page)]">
      <Icon className="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <span className="block text-[10px] uppercase tracking-wider text-[var(--text-secondary)] mb-0.5">{label}</span>
        <span className="block select-all break-all font-mono text-sm text-[var(--text-primary)]">{value}</span>
        <span className="block text-xs text-[var(--text-secondary)]" role="status">{copyStatus}</span>
      </div>
      <button
        onClick={handleCopy}
        className="p-2 rounded-lg hover:bg-[var(--chip-bg)] transition-colors flex-shrink-0"
        title="Copy"
        aria-label={`Copy ${label.toLowerCase()}`}
        type="button"
      >
        {copyStatus === 'Copied to clipboard.' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4 text-[var(--text-secondary)]" />}
      </button>
    </div>
  );
}

/* ───── Payment Detail Modal ───── */
function PaymentDetailModal({ method, onClose, onRestoreFocus }: { method: PaymentMethod | null; onClose: () => void; onRestoreFocus: () => void }) {
  const hint = method?.iconHint?.toLowerCase() ?? '';
  const details = method?.details;
  const useReceiptCopy = method && usesLegacyReceiptInstructions(method);
  const instructions = useReceiptCopy ? RECEIPT_INSTRUCTIONS : details?.instructions;
  const externalUrl = webUrl(method?.url);
  const qrUrl = webUrl(details?.qrCodeUrl);
  const linksToDiscord = externalUrl && /^https?:\/\/(?:www\.)?discord(?:\.gg|\.com)\//i.test(externalUrl);

  return (
    <Dialog.Root open={Boolean(method)} onOpenChange={open => { if (!open) onClose(); }}>
      {method && (
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={event => {
              event.preventDefault();
              onRestoreFocus();
            }}
            className="fixed left-1/2 top-1/2 z-[101] flex max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[var(--divider)]"
            style={{ background: 'var(--bg-surface)' }}
          >
            {/* Branded Header */}
            <div
              className={`${styles.paymentDialogHeader} relative px-6 py-5 flex items-center gap-4 flex-shrink-0`}
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'var(--bg-surface)' }}
              >
                <PaymentIcon hint={hint} />
              </div>
              <div>
                <Dialog.Title className="text-lg font-bold font-['Poppins',sans-serif]">{method.label}</Dialog.Title>
                <p className="text-sm opacity-80">{useReceiptCopy && method.description === 'Thank you for your support!' ? RECEIPT_DESCRIPTION : method.description}</p>
              </div>
              <Dialog.Close
                type="button"
                aria-label="Close payment details"
                className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-[var(--bg-surface)] transition-colors"
              >
                <X className="w-5 h-5" />
              </Dialog.Close>
            </div>

            {/* Content */}
            <div className="p-6 space-y-3 overflow-y-auto min-h-0">
              {instructions && (
                <p className="text-sm text-[var(--text-secondary)] mb-4 leading-relaxed">
                  {instructions}
                </p>
              )}

              {details?.number && <CopyableField label="Number" value={details.number} icon={Phone} />}
              {details?.email && <CopyableField label="Email" value={details.email} icon={Mail} />}
              {details?.address && <CopyableField label="Address" value={details.address} icon={Hash} />}
              {details?.accountName && (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-page)]">
                  <Users className="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-[var(--text-secondary)] mb-0.5">Account Name</span>
                    <span className="block text-sm text-[var(--text-primary)]">{details.accountName}</span>
                  </div>
                </div>
              )}
              {details?.network && (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-page)]">
                  <Globe2 className="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-[var(--text-secondary)] mb-0.5">Network</span>
                    <span className="block text-sm text-[var(--text-primary)]">{details.network}</span>
                  </div>
                </div>
              )}

              {qrUrl && (
                <div className="flex justify-center pt-2">
                  <img src={qrUrl} alt="Payment QR code" className="w-40 h-40 rounded-xl border border-[var(--divider)]" />
                </div>
              )}

              {/* External link button if URL is set */}
              {externalUrl && (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.paymentDialogLink} flex items-center justify-center gap-2 w-full mt-4 py-3 rounded-xl font-semibold text-sm transition-all hover:opacity-90`}
                >
                  <ExternalLink className="w-4 h-4" />
                  {linksToDiscord ? 'Open Discord' : `Open ${method.label}`}
                </a>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  );
}

const costPattern = /^(?:USD\s*)?\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:USD)?(?:\s*(?:\/\s*|per\s+)?(mo(?:nth(?:ly)?)?|yr|year(?:ly)?|annum|annually))?$/i;
const costFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function parseAnnualCost(value: string): number | null {
  // Match prices and billing periods, while retaining status text in the legend.
  const match = value.trim().match(costPattern);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ''));
  const annualAmount = /^mo/i.test(match[2] ?? '') ? amount * 12 : amount;
  return Number.isFinite(annualAmount) ? annualAmount : null;
}

function RunningCosts({ items }: { items: TransparencyItem[] }) {
  const { theme } = useTheme();
  const { activeTheme } = useThemeEngineContext();
  const variables = activeTheme?.css_variables;
  const modeVariables = variables?.[theme];
  const palette = typeof modeVariables === 'object' ? modeVariables : variables;

  const costs = items.map(item => ({ ...item, amount: parseAnnualCost(item.value) }));
  const paidCosts = costs.filter(({ amount }) => amount > 0).map((item, index) => {
    const slot = index % 5 + 1;
    const token = `chart-${slot}`;
    const customColor = palette?.[`--${token}`] ?? palette?.[token];
    return {
      ...item,
      color: typeof customColor === 'string' && CSS.supports('color', customColor)
        ? `var(--${token}, var(--support-chart-${slot}))`
        : `var(--support-chart-${slot})`,
    };
  });
  const otherCosts = costs.filter(({ amount }) => amount === null || amount === 0);
  const total = paidCosts.reduce((sum, { amount }) => sum + amount, 0);
  const combinedBudget = paidCosts.length === 1 && /^website operations$/i.test(paidCosts[0].label.trim());
  let covered = 0;
  const segments = paidCosts.map(({ amount, color }) => {
    const start = covered;
    const share = (amount / total) * 100;
    covered += share;
    const end = covered - Math.min(.7, share * .15);
    return `${color} ${start}% ${end}%, var(--support-surface) ${end}% ${covered}%`;
  });
  const background = paidCosts.length === 1
    ? paidCosts[0].color
    : paidCosts.length > 1 ? `conic-gradient(from -90deg, ${segments.join(', ')})` : undefined;

  return (
    <section className={styles.costs} aria-labelledby="running-cost-title">
      <h3 id="running-cost-title" className={styles.eyebrow}>Estimated annual running cost</h3>
      <div className={styles.costBreakdown}>
        <div className={styles.costChart}>
          <div className={styles.costRing} style={{ background }} aria-hidden="true" />
          <p className={styles.annualCost}>
            {costs.some(({ amount }) => amount !== null) ? costFormatter.format(total) : '—'}
            <span>per year</span>
          </p>
        </div>
        {paidCosts.length > 0 && (
          <dl className={styles.ledger}>
            {paidCosts.map(({ label, description, amount, color }, index) => (
              <div key={index}>
                <dt>
                  <span className={styles.costSwatch} style={{ backgroundColor: color }} aria-hidden="true" />
                  {combinedBudget ? 'Operating budget' : label}
                </dt>
                <dd>{costFormatter.format(amount)}</dd>
                {description && <dd className={styles.costDescription}>{description}</dd>}
              </div>
            ))}
          </dl>
        )}
      </div>
      {otherCosts.length > 0 && (
        <dl className={`${styles.ledger} ${styles.otherCosts}`}>
          {otherCosts.map(({ label, description, value, amount }, index) => {
            const isMiyomiDomain = /^(?:miyomi domain|miyomi\.app)$/i.test(label.trim());
            const prepaid = isMiyomiDomain
              ? /^prepaid(?:\s+for\s+([^·]+))?(?:\s*·\s*(.+))?$/i.exec(value.trim())
              : null;
            const prepaidTerm = prepaid?.[1]?.trim();
            const domainDetails = description || prepaid?.[2];

            return (
              <div key={index} className={isMiyomiDomain ? styles.domainRow : undefined}>
                {isMiyomiDomain ? (
                  <dt>
                    <span>miyomi.app</span>
                    <small>Domain registration</small>
                    {domainDetails && <small>{domainDetails}</small>}
                  </dt>
                ) : <dt>{label}</dt>}
                <dd>
                  {prepaid ? (
                    <>
                      <span className={styles.domainStatus}>Prepaid</span>
                      {prepaidTerm && <small>{prepaidTerm}</small>}
                    </>
                  ) : amount === 0 ? costFormatter.format(amount) : value}
                </dd>
                {!isMiyomiDomain && description && <dd className={styles.costDescription}>{description}</dd>}
              </div>
            );
          })}
        </dl>
      )}
      <p className={styles.currency}>
        {combinedBudget ? 'Category totals are not yet available.' : 'Paid costs are shown as annual amounts in USD.'}
      </p>
    </section>
  );
}

/* ═══════════════════════════════════════════════
   DONATE PAGE
   ═══════════════════════════════════════════════ */
export function DonatePage() {
  const {
    goal: storedGoal,
    paymentMethods,
    transparencyItems,
    whereFundsGoItems,
    showDonationAmounts,
    showGoal,
    transparencyLastUpdated,
    loading: settingsLoading,
  } = useDonations();
  const {
    top: topSupporters,
    items: recentSupporters,
    total: supporterCount,
    totalRaisedUsd,
    loading: supportersLoading,
    loadingMore: supportersLoadingMore,
    error: supportersError,
    moreError: supportersMoreError,
    hasMore: supportersHasMore,
    loadMore: loadMoreSupporters,
    refetch: refetchSupporters,
  } = useSupportersLeaderboard(20);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const methodTrigger = useRef<HTMLButtonElement | null>(null);

  const donationGoal = storedGoal.autoCalc && totalRaisedUsd !== null
    ? { ...storedGoal, currentAmount: totalRaisedUsd }
    : storedGoal;

  const hasGoalTarget = donationGoal.targetAmount > 0;
  const progressPercent = hasGoalTarget
    ? Math.max(0, Math.min((donationGoal.currentAmount / donationGoal.targetAmount) * 100, 100))
    : 0;

  const currency = /^[a-z]{3}$/i.test(donationGoal.currency) ? donationGoal.currency : 'USD';
  const formatGoalAmount = (amount: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  const raisedAmount = formatGoalAmount(donationGoal.currentAmount);
  const goalAmount = formatGoalAmount(donationGoal.targetAmount);
  const remaining = Math.max(0, donationGoal.targetAmount - donationGoal.currentAmount);

  const enabledMethods = paymentMethods.filter(m => m.enabled).sort((a, b) => {
    const isContactA = a.iconHint === 'contact' || a.label.toLowerCase().includes('contact');
    const isContactB = b.iconHint === 'contact' || b.label.toLowerCase().includes('contact');
    if (isContactA && !isContactB) return 1;
    if (!isContactA && isContactB) return -1;
    return 0;
  });
  const rewardMethod = enabledMethods.find(method => method.id === REWARD_METHOD_ID);
  const rewardUrl = rewardMethod?.type === 'link' ? webUrl(rewardMethod.url) : undefined;
  const useReceiptCopy = rewardMethod && !rewardUrl && usesLegacyReceiptInstructions(rewardMethod);
  const donationMethods = enabledMethods.filter(method => method.id !== REWARD_METHOD_ID).map(method => ({
    method,
    externalUrl: method.type === 'link' ? webUrl(method.url) : undefined,
  }));

  function openPaymentDetails(method: PaymentMethod, trigger: HTMLButtonElement) {
    methodTrigger.current = trigger;
    setSelectedMethod(method);
  }

  const hasWhereFundsGo = whereFundsGoItems.length > 0;
  const donateAction = donationMethods.length > 0 && (
    <a className={styles.donate} href="#support-methods">
      <Heart aria-hidden="true" /> Donate
    </a>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-12 space-y-6">
      <div className={styles.overview}>
        <section className={styles.intro} aria-labelledby="support-title">
          <div className={styles.introCopy}>
            <p className={`${styles.eyebrow} ${styles.introKicker}`}>Community funded</p>
            <h1 id="support-title">
              Keep Miyomi <em>free.</em>
            </h1>
            <p className={styles.introDescription}>
              We’re a small team building Miyomi because we believe finding apps,
              extensions and guides should be easy and free for everyone.
            </p>
            {!showGoal && donateAction}
          </div>
          <div className={styles.introArt} aria-hidden="true">
            <div className={styles.kanjiMark}>
              <img src="/miyomi-kanji-art.webp" width={880} height={880} alt="" />
            </div>
          </div>
        </section>

        {showGoal && (
          <section
            className={`${styles.fundraiser}${donateAction ? ` ${styles.fundraiserWithAction}` : ''}`}
            aria-labelledby="donation-goal-title"
          >
            <div>
              <h2 className={styles.eyebrow} id="donation-goal-title">
                {donationGoal.title || 'Fundraising progress'}
              </h2>
              <p className={styles.campaignFigure}>
                {hasGoalTarget
                  ? remaining > 0 ? <>{formatGoalAmount(remaining)} <span>to go</span></> : 'Goal reached'
                  : <>{raisedAmount} <span>raised</span></>}
              </p>
              {donationGoal.description && (
                <p className={styles.goalDescription}>{donationGoal.description}</p>
              )}
            </div>
            {hasGoalTarget ? (
              <div className={styles.fundraiserProgress}>
                <div className={styles.progressLabels}>
                  <span><strong>{raisedAmount}</strong> raised</span>
                  <span><strong>{goalAmount}</strong> goal</span>
                </div>
                <progress
                  max={100}
                  value={progressPercent}
                  aria-label="Fundraising progress"
                  aria-valuetext={`${raisedAmount} raised toward the ${goalAmount} goal`}
                />
                <p className={styles.funded}>{progressPercent.toFixed(0)}% funded</p>
              </div>
            ) : (
              <p className={styles.goalDescription}>Thank you to everyone who’s chipped in.</p>
            )}
            {donateAction}
          </section>
        )}

        <section id="transparency" className={styles.transparency} aria-labelledby="transparency-title">
          <p className={`${styles.eyebrow} ${styles.sectionKicker}`}>Transparency</p>
          <h2 id="transparency-title">Where your support goes</h2>
          <p className={styles.sectionDescription}>
            We share our estimated annual costs so you can see what it takes to run Miyomi.
          </p>
          <div className={`${styles.transparencyGrid}${hasWhereFundsGo ? ` ${styles.transparencyGridWithUses}` : ''}`}>
            <RunningCosts items={transparencyItems} />
            {hasWhereFundsGo && (
              <section className={styles.uses} aria-labelledby="fund-allocation-title">
                <h3 id="fund-allocation-title" className={styles.eyebrow}>What your contribution makes possible</h3>
                <ul>
                  {whereFundsGoItems.map((item, i) => (
                    <li key={i}>
                      <h4>{item.label}</h4>
                      {item.value && <p>{item.value}</p>}
                    </li>
                  ))}
                </ul>
                <p className={styles.fundNote}>Miyomi pays no salaries and takes no profit. Your contributions help cover the resources we use to run and improve the project.</p>
              </section>
            )}
          </div>
          {transparencyLastUpdated && <p className={styles.updated}>Costs last updated {transparencyLastUpdated}.</p>}
        </section>

        <section id="support-methods" className={styles.chapter} aria-labelledby="support-methods-title">
          <h2 id="support-methods-title" className={styles.methodHeading}><Heart aria-hidden="true" /> Choose how to give</h2>
          <p className={styles.sectionDescription}>If Miyomi has been useful to you, any amount helps. Pick the payment method that works for you.</p>
          {settingsLoading ? (
            <p className={styles.methodStatus} role="status">Loading support options…</p>
          ) : donationMethods.length > 0 ? (
            <ul className={styles.methods} aria-label="Payment methods">
              {donationMethods.map(({ method, externalUrl }) => {
                const content = (
                  <>
                    <span className={styles.methodIcon} aria-hidden="true">
                      <PaymentIcon hint={method.iconHint?.toLowerCase() ?? ''} />
                    </span>
                    <span className={styles.methodText}>
                      <strong>{method.label}</strong>
                      {method.description && <span>{method.description}</span>}
                    </span>
                  </>
                );
                return (
                  <li key={method.id}>
                    {externalUrl ? (
                      <a className={styles.method} href={externalUrl} target="_blank" rel="noopener noreferrer">{content}</a>
                    ) : (
                      <button className={styles.method} type="button" aria-haspopup="dialog" onClick={event => openPaymentDetails(method, event.currentTarget)}>{content}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.methodStatus}>Support options are currently unavailable.</p>
          )}
          <p className={styles.methodContact}>
            Need a different way to donate? <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Message us on Discord</a>.
          </p>
          {rewardMethod && (
            <aside className={styles.rewardCard}>
              <div>
                <h3>Already donated?</h3>
                {useReceiptCopy && rewardMethod.description === 'Thank you for your support!'
                  ? <p>Thank you for helping keep Miyomi going. Send me your receipt so I can match it to your donation and help you claim your reward.</p>
                  : rewardMethod.description && <p>{rewardMethod.description}</p>}
              </div>
              {rewardUrl ? (
                <a className={styles.donate} href={rewardUrl} target="_blank" rel="noopener noreferrer"><Gift aria-hidden="true" /> {rewardMethod.label}</a>
              ) : (
                <button className={styles.donate} type="button" aria-haspopup="dialog" onClick={event => openPaymentDetails(rewardMethod, event.currentTarget)}>
                  <Gift aria-hidden="true" /> {rewardMethod.label}
                </button>
              )}
            </aside>
          )}
        </section>

        <motion.section
          className={styles.originalSupporters}
          aria-label="Supporters"
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
        >
          <div
            className="p-6 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-2xl"
            style={{ boxShadow: '0 6px 20px rgba(0,0,0,0.08)' }}
          >
            <SupportersLeaderboard
              top={topSupporters}
              items={recentSupporters}
              total={supporterCount}
              loading={supportersLoading}
              loadingMore={supportersLoadingMore}
              error={supportersError}
              moreError={supportersMoreError}
              hasMore={supportersHasMore}
              onLoadMore={loadMoreSupporters}
              onRetry={refetchSupporters}
              showAmounts={showDonationAmounts}
            />
          </div>
        </motion.section>

        <section id="faq" className={styles.chapter} aria-labelledby="faq-title">
          <h2 id="faq-title">Frequently asked questions</h2>
          <div className={styles.faqList}>
            <details open>
              <summary>Do I need to donate to use Miyomi?</summary>
              <p>Everyone can browse Miyomi for free. Donations are always optional.</p>
            </details>
            <details>
              <summary>What does my donation pay for?</summary>
              <p>Donations help cover hosting, storage and the tools we use to improve Miyomi and keep listings and guides current. <a href="#transparency">See the cost breakdown</a>.</p>
            </details>
            <details>
              <summary>What payment options are available?</summary>
              <p>See the current options under <a href="#support-methods">Choose how to give</a>. Select a method to open its payment page or view its transfer details.</p>
            </details>
            <details>
              <summary>Can I use a different payment method?</summary>
              <p><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Message us on Discord</a> with the method you’d like to use, and we’ll let you know what’s available.</p>
            </details>
            {rewardMethod && (
              <details>
                <summary>How do I claim my donor reward?</summary>
                {useReceiptCopy ? (
                  <p>Open <strong>{rewardMethod.label}</strong> under <a href="#support-methods">Choose how to give</a> and send me your receipt in a Discord DM or by email. Make sure the payment method and amount are visible so I can match your donation, especially if you paid through PayPal or GCash.</p>
                ) : (
                  <p>Open <strong>{rewardMethod.label}</strong> under <a href="#support-methods">Choose how to give</a> for the current instructions.</p>
                )}
              </details>
            )}
            <details>
              <summary>How else can I support Miyomi?</summary>
              <p>Found something worth sharing? <a href="/contribute">Submit an app, extension, or guide</a> to the library.</p>
            </details>
          </div>
        </section>

        <section className={styles.team} aria-labelledby="team-title">
          <div className={styles.teamArt} aria-hidden="true">
            <img src="/polic.webp" alt="" width={88} height={88} loading="lazy" />
          </div>
          <div>
            <p className={`${styles.eyebrow} ${styles.sectionKicker}`}>From the Miyomi team</p>
            <h2 id="team-title">Thanks for being part of Miyomi.</h2>
            <p className={styles.sectionDescription}>
              We’re grateful to everyone who shares an app, writes a guide, or helps cover a bill.
            </p>
          </div>
        </section>
      </div>

      {/* ── PAYMENT DETAIL MODAL ── */}
      <PaymentDetailModal method={selectedMethod} onClose={() => setSelectedMethod(null)} onRestoreFocus={() => methodTrigger.current?.focus()} />
      <BackToTopButton />
    </div>
  );
}
