import type { ReactNode } from 'react';
import { AdminFormField, AdminInput, AdminSelect } from '../admin/AdminFormElements';
import { AdminSmartSelect } from '../admin/AdminSmartSelect';
import { TagPreview } from '../ListingTags';
import { AlternativeField } from './AlternativeField';

interface Props {
  kind: 'app' | 'extension';
  form: any;
  setForm: (update: (previous: any) => any) => void;
  getDiff: (key: string) => ReactNode;
  manage: boolean;
  basic: boolean;
  types: string[];
  platforms: string[];
  tags: string[];
  language?: ReactNode;
  children: ReactNode;
}

export function ListingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-[var(--divider)] pt-4">
      <h4 className="font-semibold text-[var(--text-primary)]">{title}</h4>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4 [&>div]:min-w-0">
        {children}
      </div>
    </section>
  );
}

export function ListingFields({ kind, form, setForm, getDiff, manage, basic, types, platforms, tags, language, children }: Props) {
  const typeKey = kind === 'app' ? 'content_types' : 'types';
  const change = (key: string) => (value: string[] | string) => setForm(prev => ({ ...prev, [key]: value }));
  const content = <AdminSmartSelect chipsBelow label="Content types" options={types} value={form[typeKey] || []}
    onChange={change(typeKey)} placeholder="Select content types…" />;
  if (basic) return content;

  return (
    <>
      <ListingSection title="Discovery">
        {content}
        <AdminSmartSelect chipsBelow label="Platforms" value={form.platforms} options={platforms}
          onChange={change('platforms')} placeholder="Select platforms…" />
        <AdminSmartSelect chipsBelow label="Tags" value={form.tags} options={tags}
          onChange={change('tags')} placeholder="Add tags…" />
        {language}
        <div className={kind === 'extension' ? 'col-span-full' : 'self-center'}>
          <TagPreview tags={form.tags} types={form[typeKey]} platforms={form.platforms} status={form.dev_status} />
        </div>
        {'highlightText' in form && (
          <AdminFormField className="col-span-full" label="Feature highlights (optional, up to 3)">
            <AdminInput maxLength={110} value={form.highlightText || ''} placeholder="Offline reading, Tracking, Backups"
              onChange={e => change('highlightText')(e.target.value)} />
          </AdminFormField>
        )}
      </ListingSection>
      {children}
      <ListingSection title="Project status">
        <AdminFormField label="Development status" diffValue={getDiff('dev_status')}>
          <AdminSelect className="h-[42px]" aria-label="Development status" value={form.dev_status || 'active'}
            onChange={e => change('dev_status')(e.target.value)}>
            <option value="active">Active</option>
            {kind === 'extension' && <>
              <option value="pending">Pending</option>
              <option value="on_hold">On Hold</option>
            </>}
            <option value="discontinued">Discontinued</option>
            <option value="archived">Archived</option>
            <option value="abandoned">Abandoned</option>
            <option value="suspended">Suspended</option>
            <option value="dmca">DMCA</option>
            <option value="dead">Dead</option>
          </AdminSelect>
        </AdminFormField>
        {manage && <AlternativeField kind={kind} ownId={form.id} value={form.metadata?.replacement_id}
          onChange={replacement_id => setForm(prev => ({ ...prev, metadata: { ...prev.metadata, replacement_id } }))} />}
      </ListingSection>
    </>
  );
}
