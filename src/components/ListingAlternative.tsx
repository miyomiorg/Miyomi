import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

interface Props {
  section: 'software' | 'extensions';
  target: { id: string; slug?: string; name: string; logoUrl?: string | null };
  children?: ReactNode;
}

export function ListingAlternative({ section, target, children }: Props) {
  return (
    <div className="v5-migration">
      <Link to={'/' + section + '/' + encodeURIComponent(target.slug || target.id)}>
        {target.logoUrl && <img src={target.logoUrl} width={44} height={44} alt="" />}
        <span><small>Try instead</small><strong>{target.name}</strong></span>
        <ArrowRight size={20} aria-hidden />
      </Link>
      {children && <details>
        <summary>{section === 'software' ? 'Original download' : 'Legacy install options'}</summary>
        {children}
      </details>}
    </div>
  );
}
