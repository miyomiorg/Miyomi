import { AdminFormField, AdminSelect } from '../admin/AdminFormElements';
import { useAppMeta } from '@/hooks/useAppMeta';
import { useExtensions } from '@/hooks/useExtensions';
import { isActive } from '@/utils/listingAlternative';

interface Props {
  kind: 'app' | 'extension';
  ownId?: string;
  value?: string;
  onChange: (id?: string) => void;
}

export function AlternativeField({ kind, ownId, value, onChange }: Props) {
  const app = kind === 'app';
  const apps = useAppMeta({ enabled: app, includeRatings: false });
  const extensions = useExtensions({ enabled: !app, includeRatings: false });
  const loading = app ? apps.loading : extensions.loading;
  const options = (app ? apps.apps : extensions.extensions)
    .filter(item => item.id !== ownId && isActive(item.devStatus));

  const unavailable = value && !options.some(item => item.id === value);
  return (
    <AdminFormField label="Suggested alternative (optional)" className={app ? 'min-w-0 md:col-span-2' : 'min-w-0'}>
      <AdminSelect className="h-[42px]" aria-label="Suggested alternative" value={value || ''} disabled={loading}
        onChange={e => onChange(e.target.value || undefined)}>
        <option value="">{loading ? 'Loading…' : 'None'}</option>
        {unavailable && (
          <option value={value} disabled>Previous selection unavailable</option>
        )}
        {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </AdminSelect>
      <p className="text-xs text-[var(--text-secondary)]">
        {value && !unavailable ? '“Try instead” appears only when this listing is retired.' : 'Choose an active ' + kind + ' or leave this blank.'}
      </p>
    </AdminFormField>
  );
}
