import { DiscordIcon } from '../DiscordIcon';
import type { Provider } from '@/services/api/discussion';

export function ProviderIcon({ name }: { name: Provider }) {
  if (name === 'discord') return <DiscordIcon className="dc-discord" />;
  return <svg aria-hidden viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.95a5.09 5.09 0 0 1-2.21 3.34v2.77h3.58c2.1-1.94 3.28-4.8 3.28-8.12Z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.85A11 11 0 0 0 12 23Z"/>
    <path fill="#FBBC05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.06H2.15a11 11 0 0 0 0 9.88Z"/>
    <path fill="#EA4335" d="M12 5.38c1.61 0 3.06.55 4.2 1.64l3.14-3.14A10.53 10.53 0 0 0 12 1a11 11 0 0 0-9.85 6.06l3.69 2.85C6.71 7.31 9.14 5.38 12 5.38Z"/>
  </svg>;
}
