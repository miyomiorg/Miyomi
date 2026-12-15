import { useExtensions } from '@/hooks/useExtensions';
import { updateMode, updateSource } from '@/utils/extensionTracking';
import { TagPreview } from '@/components/ListingTags';
import React, { useState, useEffect } from 'react';
import { appsApi, guidesApi, groupsApi } from '@/services/api';
import { AdminFormField, AdminInput, AdminTextarea, AdminSelect, AdminButton, Label } from '@/components/admin/AdminFormElements';
import { AdminSmartSelect } from '@/components/admin/AdminSmartSelect';
import { SocialUrlsInput } from '@/components/admin/SocialUrlsInput';
import { InstallUrlsInput, type InstallUrlEntry } from '@/components/admin/InstallUrlsInput';
import { TutorialsInput } from '@/components/admin/TutorialsInput';
import { FlagDisplay } from '@/components/FlagDisplay';
import { Download, Palette, HelpCircle, GitBranch, Loader2, Link2, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { extractColorFromImage } from '@/utils/extractColorFromImage';
import { detectGitProvider } from '@/utils/gitProviders';
import { getFieldDiff } from '@/utils/diffUtils';

function formatSlugInput(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^\w\s.-]/g, '')
        .replace(/[\s]+/g, '-');
}

const PLATFORM_OPTIONS = ['Android', 'iOS', 'Windows', 'macOS', 'Linux', 'Web'];
const TYPE_OPTIONS = ['Anime', 'Manga', 'Light Novel'];
const TAG_OPTIONS = ['NSFW', 'SFW', 'Official', 'Fan Source'];
const LANGUAGE_OPTIONS = ['all', 'en', 'es', 'fr', 'pt', 'pt-BR', 'ja', 'zh', 'ar', 'de', 'it', 'ru', 'tr', 'vi', 'id'];

export function SharedExtensionForm({ 
    form, setForm, errors, setErrors, isAdmin = true, isBasicMode = false, originalData, manageListing = false
}: { 
    form: any, setForm: any, errors: any, setErrors: any, isAdmin?: boolean, isBasicMode?: boolean, originalData?: any,
    manageListing?: boolean
}) {
    const getDiff = (field: string) => {
        return getFieldDiff(field, originalData, form);
    };
    const [fetchingGithub, setFetchingGithub] = useState(false);
    const [extractingColor, setExtractingColor] = useState(false);
    const showReplacement = isAdmin && manageListing && form.dev_status === 'discontinued';
    const mode = updateMode(form.metadata?.update_mode);
    const source = manageListing && updateSource({
        mode, catalogue: form.metadata?.catalogue_url, repo: form.repo_url,
        installs: (form.install_urls || []).map((item: InstallUrlEntry) => item.url),
    });
    const { extensions, loading: loadingExtensions } = useExtensions({ enabled: showReplacement, includeRatings: false });
    const replacements = showReplacement ? extensions.filter(ext => ext.id !== form.id && (!ext.devStatus || ext.devStatus === 'active')) : [];
    const repoProvider = form.git_provider || 'github';
    const [manuallySelectedProvider, setManuallySelectedProvider] = useState(false);
    const [appOptions, setAppOptions] = useState<string[]>([]);
    const [appsData, setAppsData] = useState<any[]>([]);
    const [guideOptions, setGuideOptions] = useState<string[]>([]);
    const [guidesData, setGuidesData] = useState<any[]>([]);
    const [selectedGuideTitles, setSelectedGuideTitles] = useState<string[]>([]);
    const [imgCrossOrigin, setImgCrossOrigin] = useState<"anonymous" | undefined>("anonymous");

    // Compatibility Groups state
    const [compatGroups, setCompatGroups] = useState<any[]>([]);

    useEffect(() => {
        setImgCrossOrigin("anonymous");
    }, [form.icon_url]);

    useEffect(() => {
        fetchAppOptions().catch(error => console.error('Failed to load apps:', error));
        fetchGuides().catch(error => console.error('Failed to load guides:', error));
        fetchCompatData().catch(error => console.error('Failed to load compatibility options:', error));
    }, []);

    useEffect(() => {
        if (form.tutorials && Array.isArray(form.tutorials)) {
            setSelectedGuideTitles(form.tutorials.map((t: any) => t.title).filter(Boolean));
        }
    }, [form.tutorials]);

    useEffect(() => {
        if (form.icon_url && !form.icon_color) {
            handleColorExtraction(form.icon_url);
        }
    }, [form.icon_url]);

    useEffect(() => {
        if (form.repo_url && !manuallySelectedProvider && !form.git_provider) {
            setForm((f: any) => ({ ...f, git_provider: detectGitProvider(form.repo_url).toLowerCase() }));
        }
    }, [form.repo_url, manuallySelectedProvider, form.git_provider, setForm]);

    async function fetchAppOptions() {
        const data = (await appsApi.list()).sort((a, b) => a.name.localeCompare(b.name));
        if (data) {
            setAppsData(data);
            setAppOptions(data.map((a: any) => a.name));
        }
    }

    async function fetchCompatData() {
        const groups = await groupsApi.list();
        setCompatGroups(groups || []);
    }

    async function fetchGuides() {
        const data = (await guidesApi.list()).sort((a, b) => a.title.localeCompare(b.title));
        if (data) {
            setGuidesData(data);
            setGuideOptions(data.map(g => g.title));
        }
    }

    // No longer using selectedGuideTitles for sync. form.tutorials is directly modified by TutorialsInput.


    function handleCompatibleChange(selectedApps: string[]) {
        const newApps = selectedApps.filter(a => !form.compatible_with.includes(a));
        let finalSelection = [...selectedApps];

        newApps.forEach(parentName => {
            const children = appsData.filter(a => a.fork_of === parentName).map(a => a.name);
            if (children.length > 0) {
                children.forEach(child => {
                    if (!finalSelection.includes(child)) {
                        finalSelection.push(child);
                        toast.info(`Auto-selected ${child} (Fork of ${parentName})`);
                    }
                });
            }
        });

        setForm((f: any) => ({ ...f, compatible_with: finalSelection }));
    }

    async function handleColorExtraction(url: string) {
        if (!url) return;
        setExtractingColor(true);
        try {
            const color = await extractColorFromImage(url);
            if (color) {
                setForm((f: any) => ({ ...f, icon_color: color }));
            }
        } catch (e: any) {
            console.error(e);
        } finally {
            setExtractingColor(false);
        }
    }

    async function handleGithubFetch() {
        if (!form.repo_url) {
            toast.error("Please enter a GitHub URL first");
            return;
        }

        const match = form.repo_url.match(/github\.com\/([^\/]+)\/([^\/]+)/);
        if (!match) {
            toast.error("Invalid GitHub URL format");
            return;
        }

        const [_, owner, repo] = match;
        setFetchingGithub(true);

        try {
            const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`);
            if (!res.ok) throw new Error("GitHub API error: " + res.statusText);
            const data = await res.json();

            setForm((prev: any) => ({
                ...prev,
                name: prev.name || data.name,
                short_description: data.description || prev.short_description,
                source_url: data.homepage || prev.source_url,
                tags: [...new Set([...prev.tags, ...(data.topics || [])])],
                author: data.owner?.login || prev.author,
                icon_url: prev.icon_url || data.owner?.avatar_url || '',
            }));

            toast.success("Fetched metadata from GitHub");
        } catch (err: any) {
            toast.error("Failed to fetch from GitHub: " + err.message);
        } finally {
            setFetchingGithub(false);
        }
    }

    return (
        <div className={`grid grid-cols-1 ${isBasicMode ? 'max-w-3xl mx-auto' : 'lg:grid-cols-3'} gap-8 text-left`}>
            {/* Main Info */}
            <div className={`${isBasicMode ? 'space-y-6' : 'lg:col-span-2 space-y-6'}`}>
                {/* Source Repository */}
                <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                    <h3 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <GitBranch className="w-5 h-5" /> Source Repository
                    </h3>
                    <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
                        {!isBasicMode && (
                            <AdminFormField label="Author" diffValue={getDiff('author')}>
                                <AdminInput value={form.author} onChange={e => setForm((f: any) => ({ ...f, author: e.target.value }))} />
                            </AdminFormField>
                        )}
                        {!isBasicMode && (
                            <AdminFormField label="Provider" className="w-full sm:w-40" diffValue={getDiff('git_provider')}>
                                <AdminSelect
                                    value={repoProvider}
                                    onChange={e => {
                                        setForm((f: any) => ({ ...f, git_provider: e.target.value }));
                                        setManuallySelectedProvider(true);
                                    }}
                                >
                                    <option value="github">GitHub</option>
                                    <option value="gitlab">GitLab</option>
                                    <option value="codeberg">Codeberg</option>
                                    <option value="bitbucket">Bitbucket</option>
                                    <option value="forgejo">Forgejo</option>
                                    <option value="gitea">Gitea</option>
                                    <option value="other">Other</option>
                                </AdminSelect>
                            </AdminFormField>
                        )}
                        <AdminFormField label="Repository URL" className="flex-1 w-full" diffValue={getDiff('repo_url')}>
                            <AdminInput
                                value={form.repo_url}
                                onChange={e => setForm((f: any) => ({ ...f, repo_url: e.target.value }))}
                                placeholder={
                                    repoProvider === 'github' ? "https://github.com/owner/repo" :
                                        repoProvider === 'gitlab' ? "https://gitlab.com/owner/repo" :
                                            repoProvider === 'codeberg' ? "https://codeberg.org/owner/repo" :
                                                "https://git.example.com/owner/repo"
                                }
                            />
                            {/* <p className="text-xs text-[var(--text-secondary)] mt-1">Same repo URL can be used for multiple extensions.</p> */}
                        </AdminFormField>
                        {!isBasicMode && repoProvider === 'github' && (
                            <AdminButton 
                                onClick={handleGithubFetch} 
                                disabled={fetchingGithub || !form.repo_url} 
                                variant="secondary" 
                                className="w-auto self-end"
                            >
                                {fetchingGithub ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                                <span className="ml-2">Fetch Data</span>
                            </AdminButton>
                        )}
                    </div>
                </div>

                <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                    <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Basic Information</h3>
                    <AdminFormField label="Extension Name" required diffValue={getDiff('name')}>
                        {errors.name && <div className="text-red-500 text-xs font-semibold mb-1 animate-pulse">⚠️ {errors.name}</div>}
                        <AdminInput
                            value={form.name}
                            onChange={e => {
                                setForm((f: any) => ({ ...f, name: e.target.value }));
                                if (errors.name) setErrors((prev: any) => ({ ...prev, name: '' }));
                            }}
                            placeholder="Extension Name"
                            className={errors.name ? 'border-red-500 shadow-[0_0_0_1px_rgba(239,68,68,0.5)]' : ''}
                        />
                    </AdminFormField>
                    {isAdmin && (
                        <AdminFormField label="Slug (URL identifier)" required diffValue={getDiff('slug')}>
                            {errors.slug && <div className="text-red-500 text-xs font-semibold mb-1 animate-pulse">⚠️ {errors.slug}</div>}
                            <AdminInput
                                value={form.slug}
                                onChange={e => {
                                    setForm((f: any) => ({ ...f, slug: formatSlugInput(e.target.value) }));
                                    if (errors.slug) setErrors((prev: any) => ({ ...prev, slug: '' }));
                                }}
                                placeholder="auto-generated-from-name"
                                className={errors.slug ? 'border-red-500 shadow-[0_0_0_1px_rgba(239,68,68,0.5)]' : ''}
                            />
                            <p className="text-xs text-[var(--text-secondary)] mt-1">Used in the URL: /extensions/<strong>{form.slug || '...'}</strong></p>
                        </AdminFormField>
                    )}
                    <AdminFormField label="Short Description (Bio)" diffValue={getDiff('short_description')}>
                        <AdminTextarea className="h-20" value={form.short_description} onChange={e => setForm((f: any) => ({ ...f, short_description: e.target.value }))} placeholder="Brief summary displayed in header..." />
                    </AdminFormField>

                    {isBasicMode && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                            <AdminFormField label="Website URL">
                                <AdminInput value={form.source_url} onChange={e => setForm((f: any) => ({ ...f, source_url: e.target.value }))} placeholder="https://..." />
                            </AdminFormField>
                            <AdminFormField label="Social / Community Links">
                                <SocialUrlsInput
                                    value={form.social_urls}
                                    onChange={(urls) => setForm((f: any) => ({ ...f, social_urls: urls }))}
                                    placeholder="https://discord.gg/... or https://t.me/..."
                                    max={1}
                                />
                            </AdminFormField>
                        </div>
                    )}
                    {!isBasicMode && (
                        <AdminFormField label="Overview (Long Description)" diffValue={getDiff('description')}>
                            <AdminTextarea className="h-32" value={form.description} onChange={e => setForm((f: any) => ({ ...f, description: e.target.value }))} placeholder="Detailed description..." />
                        </AdminFormField>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <AdminSmartSelect
                            label="Content Types"
                            value={form.types || []}
                            onChange={(val) => setForm((f: any) => ({ ...f, types: val }))}
                            options={TYPE_OPTIONS}
                            placeholder="Anime, Manga..."
                        />
                        {!isBasicMode && (
                            <AdminSmartSelect
                                label="Language"
                                value={form.language ? form.language.split(',').map((s: string) => s.trim()).filter(Boolean) : []}
                                onChange={(val) => setForm((f: any) => ({ ...f, language: val.join(', ') }))}
                                options={LANGUAGE_OPTIONS}
                                placeholder="Select languages..."
                                creatable={true}
                                renderOption={(option: string) => (
                                    <React.Fragment key={option}>
                                        <FlagDisplay region={option === 'all' ? 'global' : option} size="small" />
                                        <span>{option === 'all' ? 'Multilingual' : option}</span>
                                    </React.Fragment>
                                )}
                            />
                        )}
                    </div>
                    {!isBasicMode && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--divider)] mt-2">
                            {'highlightText' in form && (
                                <AdminFormField label="Feature highlights (optional, up to 3)">
                                    <AdminInput maxLength={110} value={form.highlightText || ''}
                                        placeholder="Offline reading, Tracking, Backups"
                                        onChange={e => setForm((f: any) => ({ ...f, highlightText: e.target.value }))} />
                                </AdminFormField>
                            )}
                            <AdminFormField label="Development Status" diffValue={getDiff('dev_status')}>
                                <AdminSelect value={form.dev_status || 'active'} onChange={e => setForm((f: any) => ({ ...f, dev_status: e.target.value }))}>
                                    <option value="active">Active</option>
                                    <option value="pending">Pending</option>
                                    <option value="on_hold">On Hold</option>
                                    <option value="discontinued">Discontinued</option>
                                    <option value="abandoned">Abandoned</option>
                                    <option value="suspended">Suspended</option>
                                    <option value="dmca">DMCA</option>
                                    <option value="dead">Dead</option>
                                </AdminSelect>
                            </AdminFormField>
                            {showReplacement && (
                                <AdminFormField label="Recommended replacement (optional)">
                                    <AdminSelect aria-label="Recommended replacement" value={form.metadata?.replacement_id || ""} disabled={loadingExtensions}
                                        onChange={e => {
                                            const replacement_id = e.target.value || undefined;
                                            setForm((f: any) => ({ ...f, metadata: { ...f.metadata, replacement_id } }));
                                        }}>
                                        <option value="">{loadingExtensions ? "Loading repositories…" : "No recommendation"}</option>
                                        {form.metadata?.replacement_id && !replacements.some(ext => ext.id === form.metadata.replacement_id) && (
                                            <option value={form.metadata.replacement_id} disabled>Previous selection unavailable</option>
                                        )}
                                        {replacements.map(ext => <option key={ext.id} value={ext.id}>{ext.name}</option>)}
                                    </AdminSelect>
                                    <p className="text-xs text-[var(--text-secondary)]">Visitors see a link to this extension. Older install options stay available below it.</p>
                                </AdminFormField>
                            )}
                            {isAdmin && manageListing && (!form.dev_status || form.dev_status === 'active') && (
                                <AdminFormField label="Update source" className="min-w-0">
                                    <AdminSelect aria-label="Update source" value={mode} onChange={e => {
                                        const update_mode = e.target.value;
                                        setForm((f: any) => ({ ...f, metadata: { ...f.metadata, update_mode } }));
                                    }}>
                                        <option value="auto">Automatic</option>
                                        <option value="catalogue">GitHub catalogue file</option>
                                        <option value="release">Latest GitHub release</option>
                                        <option value="activity">Source code activity</option>
                                        <option value="manual">Manual date only</option>
                                    </AdminSelect>
                                    {mode === 'catalogue' && (
                                        <AdminInput aria-label="Catalogue file URL" type="url" placeholder="GitHub file URL (.json or .pb)"
                                            value={form.metadata?.catalogue_url || ''} onChange={e => {
                                                const catalogue_url = e.target.value;
                                                setForm((f: any) => ({ ...f, metadata: { ...f.metadata, catalogue_url } }));
                                            }} />
                                    )}
                                    <p className="text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                                        {source ? source.kind === 'catalogue'
                                            ? 'Tracks ' + source.repo + ' · ' + source.branch + '/' + source.path
                                            : source.kind === 'release' ? 'Tracks published releases from ' + source.repo
                                            : 'Shows code changes in ' + source.repo + ' as source activity.'
                                            : mode === 'catalogue' ? 'Paste a public GitHub file link or its raw URL.'
                                            : mode === 'manual' ? 'Leave the date blank to hide it.'
                                            : mode === 'auto' ? 'No supported feed detected. You can set a date or choose a GitHub file.'
                                            : 'Enter a GitHub project URL in the repository field.'}
                                    </p>
                                </AdminFormField>
                            )}
                            <AdminFormField label={mode === 'manual' ? 'Reported update date' : 'Reported update date (fallback)'} diffValue={getDiff('last_updated')}>
                                <AdminInput aria-label="Reported update date" type="date" value={form.last_updated?.split('T')[0] || ''} onChange={e => setForm((f: any) => ({ ...f, last_updated: e.target.value }))} />
                            </AdminFormField>
                        </div>
                    )}
                </div>

                {!isBasicMode && (
                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4 flex items-center gap-2">
                            <Layers className="w-5 h-5" /> Compatibility & Source
                        </h3>
                        
                        <div className="space-y-1">
                            <Label className="mb-1">Compatibility Groups</Label>
                            <div className="text-xs text-[var(--text-secondary)] mb-2">
                                Select group tags to auto-link compatible apps. Apps in the same group will automatically support this extension.
                            </div>
                            <AdminSmartSelect
                                value={form._selectedGroupNames || []}
                                onChange={(selectedNames: string[]) => {
                                    setForm((f: any) => ({ ...f, _selectedGroupNames: selectedNames }));
                                    // Store group IDs for save logic
                                    const selectedIds = compatGroups
                                        .filter((g: any) => selectedNames.includes(g.name))
                                        .map((g: any) => g.id);
                                    setForm((f: any) => ({ ...f, _selectedGroupIds: selectedIds }));
                                }}
                                options={compatGroups.map((g: any) => g.name)}
                                placeholder="Select compatibility groups..."
                                renderOption={(option: string) => {
                                    const group = compatGroups.find((g: any) => g.name === option);
                                    return (
                                        <span className="flex items-center gap-2">
                                            <span
                                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                                style={{ background: group?.color || '#6366F1' }}
                                            />
                                            {option}
                                        </span>
                                    );
                                }}
                            />
                        </div>

                        <div className="space-y-1 pt-2 border-t border-[var(--divider)]">
                            <Label className="mb-1">Compatible Apps (Individual)</Label>
                            <div className="text-xs text-[var(--text-secondary)] mb-2">
                                Manually select apps. Auto-selects forks if parent is chosen. These merge with group-derived apps.
                            </div>
                            <AdminSmartSelect
                                value={form.compatible_with}
                                onChange={handleCompatibleChange}
                                options={appOptions}
                                placeholder="Select apps..."
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                            <AdminFormField label="Website URL" diffValue={getDiff('source_url')}>
                                <AdminInput value={form.source_url} onChange={e => setForm((f: any) => ({ ...f, source_url: e.target.value }))} placeholder="https://..." />
                            </AdminFormField>
                            <AdminFormField label="Social / Community Links" diffValue={getDiff('social_urls')}>
                                <SocialUrlsInput
                                    value={form.social_urls}
                                    onChange={(urls) => setForm((f: any) => ({ ...f, social_urls: urls }))}
                                    placeholder="https://discord.gg/... or https://t.me/..."
                                    max={5}
                                />
                            </AdminFormField>
                        </div>
                    </div>
                )}

                {!isBasicMode && (
                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2 mb-2">
                            <Link2 className="w-5 h-5" /> Install URLs
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] -mt-1 mb-3">
                            Add custom install buttons for each compatible app. Use "Auto" for deep links that open the app, or "Copy" for URLs users can copy.
                        </p>
                        <InstallUrlsInput
                            value={form.install_urls}
                            onChange={urls => setForm((f: any) => ({ ...f, install_urls: urls }))}
                        />
                    </div>
                )}

                {isAdmin && (
                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4 flex items-center gap-2">
                            <HelpCircle className="w-4 h-4" /> Tutorials & Guides
                        </h3>
                        <div className="space-y-4">
                            <TutorialsInput
                                value={form.tutorials}
                                onChange={(tutorials) => setForm((f: any) => ({ ...f, tutorials }))}
                                guidesData={guidesData}
                            />
                            <div className="text-xs text-[var(--text-secondary)]">
                                Optional. Add a video on its own or attach one to a written guide.
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Sidebar Metadata */}
            {/* Sidebar Metadata */}
            {!isBasicMode && (
                <div className="space-y-6">
                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Appearance</h3>
                        <AdminFormField label="Icon URL" diffValue={getDiff('icon_url')}>
                            <AdminInput value={form.icon_url} onChange={e => setForm((f: any) => ({ ...f, icon_url: e.target.value }))} placeholder="https://..." />
                        </AdminFormField>
                        <div className="flex items-center gap-4">
                            {form.icon_url && (
                                <img 
                                    src={form.icon_url} 
                                    alt="Icon Preview" 
                                    crossOrigin={imgCrossOrigin} 
                                    onError={() => {
                                        if (imgCrossOrigin === "anonymous") {
                                            setImgCrossOrigin(undefined);
                                        }
                                    }}
                                    className="w-12 h-12 rounded-xl object-cover bg-gray-100 dark:bg-gray-800" 
                                />
                            )}
                        </div>
                        <AdminFormField label="Icon Color" diffValue={getDiff('icon_color')}>
                            <div className="flex gap-2 items-center">
                                <div className="relative w-12 h-10 rounded-lg border border-[var(--divider)] overflow-hidden cursor-pointer shadow-sm">
                                    <input
                                        type="color"
                                        value={form.icon_color || '#ffffff'}
                                        onChange={e => setForm((f: any) => ({ ...f, icon_color: e.target.value }))}
                                        className="absolute -top-2 -left-2 w-20 h-20 p-0 border-0 cursor-pointer"
                                    />
                                    <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: form.icon_color || 'transparent' }}></div>
                                </div>
                                <AdminInput value={form.icon_color} onChange={e => setForm((f: any) => ({ ...f, icon_color: e.target.value }))} placeholder="#3B82F6" className="font-mono flex-1" />
                                <span title="Auto-extract from Icon">
                                    <AdminButton type="button" variant="secondary" onClick={() => handleColorExtraction(form.icon_url)} disabled={!form.icon_url || extractingColor} className="px-3">
                                        {extractingColor ? <Loader2 className="w-4 h-4 animate-spin" /> : <Palette className="w-4 h-4" />}
                                    </AdminButton>
                                </span>
                            </div>
                        </AdminFormField>
                    </div>

                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Status & Metadata</h3>
                        {isAdmin && (
                            <AdminFormField label="Status" diffValue={getDiff('status')}>
                                <AdminSelect value={form.status} onChange={e => setForm((f: any) => ({ ...f, status: e.target.value }))}>
                                    <option value="approved">Approved</option>
                                    <option value="pending">Pending</option>
                                    <option value="rejected">Rejected</option>
                                </AdminSelect>
                            </AdminFormField>
                        )}
                        {isAdmin && (
                            <div className="grid grid-cols-2 gap-4">
                                <AdminFormField label="Downloads" diffValue={getDiff('download_count')}>
                                    <AdminInput type="number" value={form.download_count} onChange={e => setForm((f: any) => ({ ...f, download_count: parseInt(e.target.value) || 0 }))} placeholder="0" />
                                </AdminFormField>
                                <AdminFormField label="Legacy likes" diffValue={getDiff('likes_count')}>
                                    <AdminInput type="number" value={form.likes_count} onChange={e => setForm((f: any) => ({ ...f, likes_count: parseInt(e.target.value) || 0 }))} placeholder="0" />
                                </AdminFormField>
                            </div>
                        )}
                    </div>

                    <div className="p-6 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Metadata</h3>
                        <AdminSmartSelect
                            label="Platforms"
                            value={form.platforms}
                            onChange={(val) => setForm((f: any) => ({ ...f, platforms: val }))}
                            options={PLATFORM_OPTIONS}
                            placeholder="Select platforms..."
                        />
                        <div className="pt-2">
                            <AdminSmartSelect
                                label="Tags"
                                value={form.tags}
                                onChange={(val) => setForm((f: any) => ({ ...f, tags: val }))}
                                options={TAG_OPTIONS}
                                placeholder="Add tags..."
                            />
                            <TagPreview tags={form.tags} types={form.types} platforms={form.platforms} status={form.dev_status} />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
