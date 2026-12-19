import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '../ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { AdminFormField } from '../admin/AdminFormElements';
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

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const selected = options.find(item => item.id === value);
  const label = loading ? 'Loading…' : selected?.name || (value ? 'Previous selection unavailable' : 'None');
  const matches = open ? options.filter(item => item.name.toLowerCase().includes(query)) : [];
  const rank = (name: string) => name === query ? 0 : name.startsWith(query) ? 1 : 2;
  if (query) matches.sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()));

  function choose(id?: string) {
    onChange(id);
    setSearch('');
    setOpen(false);
  }

  return (
    <AdminFormField label="Suggested alternative" className="min-w-0">
      <Popover open={open} onOpenChange={next => { setOpen(next); setSearch(''); }}>
        <PopoverTrigger asChild>
          <button type="button" disabled={loading} title={label} aria-label={'Suggested alternative, ' + label}
            className="flex h-[42px] w-full min-w-0 items-center gap-2 rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]">
            <span className="flex-1 truncate text-left">{label}</span>
            <ChevronsUpDown size={16} aria-hidden className="shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" collisionPadding={12} className="w-80 max-w-[calc(100vw-24px)] p-0">
          <Command label="Suggested alternative" shouldFilter={false}>
            <CommandInput placeholder={'Search ' + kind + 's…'} value={search} onValueChange={setSearch} />
            <CommandList className="max-h-[min(15rem,calc(var(--radix-popover-content-available-height)-3rem))]">
              <CommandEmpty>No matches found.</CommandEmpty>
              {!query && <CommandItem value="clear-selection" onSelect={() => choose()}>None</CommandItem>}
              {matches.slice(0, 30).map(item => (
                <CommandItem key={item.id} value={item.id} onSelect={() => choose(item.id)}>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
                  {item.id === value && <Check aria-hidden className="ml-auto shrink-0" />}
                </CommandItem>
              ))}
            </CommandList>
            {matches.length > 30 && <p className="px-3 py-2 text-xs text-muted-foreground">Showing 30 of {matches.length}. Type to narrow the list.</p>}
          </Command>
        </PopoverContent>
      </Popover>
      <p className="text-xs text-[var(--text-secondary)]">
        {selected ? 'Shown only when suspended or retired.' : 'Optional. Choose an active ' + kind + '.'}
      </p>
    </AdminFormField>
  );
}
