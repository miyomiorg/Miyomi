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
import { SupportersLeaderboard } from '../components/supporters/SupportersLeaderboard';
import { BackToTopButton } from '../components/BackToTopButton';
import type { PaymentMethod, TransparencyItem } from '@/types/donations';
import styles from './DonatePage.module.css';

const DISCORD_URL = 'https://discord.gg/hfYtH9hrRm';
const REWARD_METHOD_ID = 'contact_team';
const RECEIPT_DESCRIPTION = 'Send me your donation receipt';
const RECEIPT_INSTRUCTIONS = 'I handle reward claims personally. Send me your donation receipt in a Discord DM or by email, with the payment method and amount visible. That helps me match your donation, especially if you paid through PayPal or GCash.';

function webUrl(value?: string) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/* ───── brand colors per payment provider ───── */
const BRAND_COLORS: Record<string, { bg: string; accent: string; text: string }> = {
  bkash: { bg: '#E2136E', accent: '#C70D5A', text: '#fff' },
  nagad: { bg: '#F6921E', accent: '#E07D0D', text: '#fff' },
  rocket: { bg: '#8B2F8B', accent: '#722778', text: '#fff' },
  upay: { bg: '#00A651', accent: '#008C44', text: '#fff' },
  upi: { bg: '#5F259F', accent: '#4A1D7D', text: '#fff' },
  paytm: { bg: '#00BAF2', accent: '#0098C8', text: '#fff' },
  gcash: { bg: '#007DFE', accent: '#0065CC', text: '#fff' },
  maya: { bg: '#2BC44D', accent: '#22A33E', text: '#fff' },
  grabpay: { bg: '#00B14F', accent: '#008D3F', text: '#fff' },
  dana: { bg: '#118EEA', accent: '#0D73BF', text: '#fff' },
  gopay: { bg: '#00AED6', accent: '#008EB0', text: '#fff' },
  paypal: { bg: '#003087', accent: '#002266', text: '#fff' },
  binance: { bg: '#b87d03', accent: '#8a5d00', text: '#fff' },
  bitcoin: { bg: '#F7931A', accent: '#D97F15', text: '#fff' },
  ethereum: { bg: '#627EEA', accent: '#4A65CC', text: '#fff' },
  usdt: { bg: '#26A17B', accent: '#1E8264', text: '#fff' },
  wise: { bg: '#9FE870', accent: '#7CC755', text: '#1A1A2E' },
  bank: { bg: '#1A1A2E', accent: '#111122', text: '#fff' },
  contact: { bg: '#6C5CE7', accent: '#5A4BD1', text: '#fff' },
  razorpay: { bg: '#0B6CBB', accent: '#085699', text: '#fff' },
};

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
  const brand = BRAND_COLORS[hint];
  const details = method?.details;
  const isReward = method?.id === REWARD_METHOD_ID;
  const instructions = isReward ? RECEIPT_INSTRUCTIONS : details?.instructions;
  const externalUrl = webUrl(method?.url);
  const qrUrl = webUrl(details?.qrCodeUrl);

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
              className="relative px-6 py-5 flex items-center gap-4 flex-shrink-0"
              style={{
                background: brand
                  ? `linear-gradient(135deg, ${brand.bg}, ${brand.accent})`
                  : 'linear-gradient(135deg, var(--brand), var(--chart-3))',
              }}
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.2)' }}
              >
                <PaymentIcon hint={hint} />
              </div>
              <div style={{ color: brand?.text || '#fff' }}>
                <Dialog.Title className="text-lg font-bold font-['Poppins',sans-serif]">{method.label}</Dialog.Title>
                <p className="text-sm opacity-80">{isReward ? RECEIPT_DESCRIPTION : method.description}</p>
              </div>
              <Dialog.Close
                type="button"
                aria-label="Close payment details"
                className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-white/20 transition-colors"
                style={{ color: brand?.text || '#fff' }}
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
                  className="flex items-center justify-center gap-2 w-full mt-4 py-3 rounded-xl font-semibold text-sm transition-all hover:opacity-90"
                  style={{
                    background: brand ? brand.bg : 'var(--brand)',
                    color: brand?.text || '#fff',
                  }}
                >
                  <ExternalLink className="w-4 h-4" />
                  {isReward ? 'Open Discord' : `Open ${method.label}`}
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
  const costs = items.map((item, index) => ({
    ...item,
    amount: parseAnnualCost(item.value),
    color: `var(--support-slice-${index % 5 + 1})`,
  }));
  const paidCosts = costs.filter(({ amount }) => amount > 0);
  const total = paidCosts.reduce((sum, { amount }) => sum + amount, 0);
  let covered = 0;
  const segments = paidCosts.map(({ amount, color }) => {
    const start = covered;
    covered += (amount / total) * 100;
    return `${color} ${start}% ${covered}%`;
  });
  const background = paidCosts.length === 1
    ? paidCosts[0].color
    : paidCosts.length > 1 ? `conic-gradient(${segments.join(', ')})` : undefined;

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
        {costs.length > 0 && (
          <dl className={styles.ledger}>
            {costs.map(({ label, value, amount, color }, index) => (
              <div key={index}>
                <dt>
                  <span className={styles.costSwatch} style={{ backgroundColor: amount > 0 ? color : undefined }} aria-hidden="true" />
                  {label}
                </dt>
                <dd>
                  {amount === null ? value : costFormatter.format(amount)}
                  {paidCosts.length === 1 && amount > 0 && /^website operations$/i.test(label.trim()) && (
                    <>
                      {' combined'}
                      <ul className={styles.costCategories}>
                        <li>Backend and infrastructure</li>
                        <li>Maintenance and miscellaneous</li>
                      </ul>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <p className={styles.currency}>Paid costs are shown as annual amounts in USD.</p>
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
  const donationMethods = enabledMethods.filter(method => method.id !== REWARD_METHOD_ID).map(method => ({
    method,
    externalUrl: method.type === 'link' ? webUrl(method.url) : undefined,
  }));
  const paymentGroups = [
    { label: 'Online payments', className: styles.directMethods, entries: donationMethods.filter(entry => entry.externalUrl) },
    { label: 'Other payment methods', className: styles.detailsMethods, entries: donationMethods.filter(entry => !entry.externalUrl) },
  ];

  function openPaymentDetails(method: PaymentMethod, trigger: HTMLButtonElement) {
    methodTrigger.current = trigger;
    setSelectedMethod(method);
  }

  const hasWhereFundsGo = whereFundsGoItems.length > 0;
  const donateAction = enabledMethods.length > 0 && (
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
              Keep Miyomi <em>alive.</em>
            </h1>
            <p className={styles.introDescription}>
              Miyomi is a free community library for apps, extensions, repositories, and guides.
              Your support keeps it online and independent.
            </p>
            {!showGoal && donateAction}
          </div>
          <div className={styles.introArt} aria-hidden="true">
            <img src="/miyomi-kanji-art.webp" width={880} height={880} alt="" />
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
              <p className={styles.goalDescription}>The fundraising goal will be announced here.</p>
            )}
            {donateAction}
          </section>
        )}

        <section id="transparency" className={styles.transparency} aria-labelledby="transparency-title">
          <p className={`${styles.eyebrow} ${styles.sectionKicker}`}>Transparency</p>
          <h2 id="transparency-title">Where your support goes</h2>
          <p className={styles.sectionDescription}>
            Donations cover running costs and improvements to the library.
          </p>
          <div className={`${styles.transparencyGrid}${hasWhereFundsGo ? ` ${styles.transparencyGridWithUses}` : ''}`}>
            <RunningCosts items={transparencyItems} />
            {hasWhereFundsGo && (
              <section className={styles.uses} aria-labelledby="fund-allocation-title">
                <h3 id="fund-allocation-title" className={styles.eyebrow}>What donations pay for</h3>
                <ul>
                  {whereFundsGoItems.map((item, i) => (
                    <li key={i}>
                      <h4>{item.label}</h4>
                      {item.value && <p>{item.value}</p>}
                    </li>
                  ))}
                </ul>
                <p className={styles.fundNote}>Miyomi pays no salaries and takes no profit.</p>
              </section>
            )}
          </div>
          {transparencyLastUpdated && <p className={styles.updated}>Costs last updated {transparencyLastUpdated}.</p>}
        </section>

        <section id="support-methods" className={styles.chapter} aria-labelledby="support-methods-title">
          <h2 id="support-methods-title" className={styles.methodHeading}><Heart aria-hidden="true" /> Choose how to give</h2>
          <p className={styles.sectionDescription}>Miyomi is free for everyone. Give only if you’d like to.</p>
          {settingsLoading ? (
            <p className={styles.methodStatus} role="status">Loading support options…</p>
          ) : donationMethods.length > 0 ? (
            <div className={styles.paymentGroups}>
              {paymentGroups.filter(group => group.entries.length > 0).map(group => (
                <ul key={group.label} className={`${styles.methods} ${group.className}`} aria-label={group.label}>
                  {group.entries.map(({ method, externalUrl }) => {
                    const hint = method.iconHint?.toLowerCase() ?? '';
                    const brand = BRAND_COLORS[hint];
                    const content = (
                      <>
                        <span className={styles.methodIcon} style={{ color: brand?.bg }} aria-hidden="true">
                          <PaymentIcon hint={hint} />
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
                          <a className={styles.method} href={externalUrl} target="_blank" rel="noopener noreferrer">
                            {content}
                            <span className={styles.methodAction} aria-hidden="true">Open {method.label}</span>
                          </a>
                        ) : (
                          <button className={styles.method} type="button" aria-haspopup="dialog" onClick={event => openPaymentDetails(method, event.currentTarget)}>{content}</button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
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
                <p>Send your receipt so I can match your donation and verify your reward claim.</p>
              </div>
              <button className={styles.donate} type="button" aria-haspopup="dialog" onClick={event => openPaymentDetails(rewardMethod, event.currentTarget)}>
                <Gift aria-hidden="true" /> {rewardMethod.label}
              </button>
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
              <p>No. Miyomi’s library is free to browse and donations are optional.</p>
            </details>
            <details>
              <summary>What does my donation pay for?</summary>
              <p>Donations help keep the website online, maintain listings and guides, and cover unexpected costs. <a href="#transparency">See the cost breakdown</a>.</p>
            </details>
            <details>
              <summary>What payment options are available?</summary>
              <p><a href="#support-methods">Choose how to give</a> lists the available options. Some open the payment provider directly. Others show details such as the address and network.</p>
            </details>
            <details>
              <summary>Can I use a different payment method?</summary>
              <p><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Message us on Discord</a> with the method you’d like to use, and we’ll let you know what’s available.</p>
            </details>
            {rewardMethod && (
              <details>
                <summary>How do I claim my donor reward?</summary>
                <p>Open <strong>Claim Your Reward</strong> under <a href="#support-methods">Choose how to give</a> and send me your receipt in a Discord DM or by email. Make sure the payment method and amount are visible so I can match your donation, especially if you paid through PayPal or GCash.</p>
              </details>
            )}
            <details>
              <summary>How else can I support Miyomi?</summary>
              <p>You can <a href="/contribute">submit an app, extension, or guide</a> to help keep the library useful.</p>
            </details>
          </div>
        </section>

        <section className={styles.team} aria-labelledby="team-title">
          <div className={styles.teamArt} aria-hidden="true">
            <img src="/polic.webp" alt="" width={88} height={88} loading="lazy" />
          </div>
          <div>
            <p className={`${styles.eyebrow} ${styles.sectionKicker}`}>From the Miyomi team</p>
            <h2 id="team-title">Thank you for keeping Miyomi going.</h2>
            <p className={styles.sectionDescription}>
              Miyomi started as a small project. Every submitted listing, guide, and donation helps this community library grow.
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
