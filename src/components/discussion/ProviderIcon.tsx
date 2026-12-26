import { DiscordIcon } from '../DiscordIcon';
import type { Provider } from '@/services/api/discussion';

export function ProviderIcon({ name }: { name: Provider }) {
  if (name === 'discord') return <DiscordIcon className="dc-discord" />;
  return <svg aria-hidden viewBox="0 0 24 24">
    {name === 'google' && <>
      <path fill="#4285F4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.95a5.09 5.09 0 0 1-2.21 3.34v2.77h3.58c2.1-1.94 3.28-4.8 3.28-8.12Z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.85A11 11 0 0 0 12 23Z"/>
      <path fill="#FBBC05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.06H2.15a11 11 0 0 0 0 9.88Z"/>
      <path fill="#EA4335" d="M12 5.38c1.61 0 3.06.55 4.2 1.64l3.14-3.14A10.53 10.53 0 0 0 12 1a11 11 0 0 0-9.85 6.06l3.69 2.85C6.71 7.31 9.14 5.38 12 5.38Z"/>
    </>}
    {name === 'anilist' && <>
      <rect width="24" height="24" rx="5" fill="#152232"/>
      <path d="M12.8 5H16v11h5v3h-8.2Z" fill="#20aeff"/>
      <path d="M2 19 6.8 5h3.4l5 14h-3.7l-.85-2.9H6.35L5.5 19Zm5-5.8h2.9L8.5 8Z" fill="#fff" fillRule="evenodd"/>
    </>}
    {name === 'disqus' && <>
      <path fill="#2598ff" d="M2.5 17.6A11 11 0 1 1 6.7 22L1 23Z"/>
      <path fill="white" fillRule="evenodd" d="M7 6.5h4.8c8.6 0 8.6 11 0 11H7Zm3.3 3v5h1.5c4 0 4-5 0-5Z"/>
    </>}
  </svg>;
}
