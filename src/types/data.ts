

export type ContentType = 'Anime' | 'Manga' | 'Light Novel' | 'Multi' | (string & {});
export type Platform = 'Android' | 'iOS' | 'Windows' | 'Mac' | 'Linux' | 'Web';
export type CommunityPlatform = 'Discord' | 'GitHub' | 'Reddit' | 'Telegram' | 'Matrix';
export type WebsiteCategory = 'Manga' | 'Anime' | 'Light Novel' | 'Tracker' | 'Community';
export type GuideIcon = 'download' | 'settings' | 'book' | 'help';
export type FAQCategory = 'installation' | 'configuration' | 'extensions' | 'troubleshooting' | 'general';


export interface AppTutorial {
    videoUrl?: string;
    title: string;
    type: 'video' | 'guide' | 'external' | 'custom';
    url: string;
    description?: string;
}

export interface ReleaseSummary {
    version: string;
    date: string;
    downloads: number;
    url: string;
    checked: number;
}

export interface AppData {
    screenshots?: import('../utils/appScreenshots').Screenshot[];
    githubRelease?: ReleaseSummary;
    releaseDate?: string;
    highlights?: string[];
    seoTitle?: string | null;
    moderatorNote?: string | null;
    noteSeverity?: string | null;
    noticeSticky?: boolean;
    id: string;
    slug?: string;
    name: string;
    status?: string;
    shortDescription?: string;
    description: string;
    version?: string;
    devStatus?: string;
    replacementId?: string;
    gitProvider?: string;
    contentTypes: readonly ContentType[];
    platforms: readonly Platform[];
    accentColor?: string;
    logoUrl?: string;
    author?: string;
    keywords?: readonly string[];
    supportedExtensions: readonly string[];
    lastUpdated?: string;
    githubUrl?: string;
    getApp?: string;
    officialSite?: string;
    discordUrl?: string;
    socialUrls?: string[];
    tutorials?: readonly AppTutorial[];
    rating?: number;
    ratingCount?: number;
    downloads?: number;
    likes?: number;
    forkOf?: string;
    upstreamUrl?: string;
    createdAt?: string;
}


export interface ExtensionTutorial {
    videoUrl?: string;
    title: string;
    type: 'video' | 'guide' | 'external' | 'custom';
    url: string;
    description?: string;
    manualUrl?: string;
}

export interface InstallUrl {
    label: string;
    url: string;
    type: 'auto' | 'copy';
}

export interface ExtensionData {
    verifiedUpdate?: import('../utils/extensionTracking').ExtensionUpdate;
    listingEditedAt?: string;
    replacementId?: string;
    ratingCount?: number;
    highlights?: string[];
    platforms?: string[];
    author?: string;
    seoTitle?: string | null;
    moderatorNote?: string | null;
    noteSeverity?: string | null;
    noticeSticky?: boolean;
    id: string;
    slug?: string;
    name: string;
    info?: string;
    shortDescription?: string;
    logoUrl?: string;
    types: readonly ContentType[];
    language: string;
    region?: string;
    accentColor?: string;
    autoUrl: string;
    manualUrl: string;
    installUrls?: InstallUrl[];
    supportedApps: readonly string[];
    lastUpdated?: string;
    overview?: string;
    github?: string;
    gitProvider?: string;
    website?: string;
    keywords?: readonly string[];
    tutorials?: readonly ExtensionTutorial[];
    rating?: number;
    socialUrls?: string[];
    downloadCount?: number;
    likes?: number;
    createdAt?: string;
    devStatus?: string;
}


export interface CommunityData {
    id: string;
    name: string;
    description: string;
    members: string;
    link: string;
    color: string;
    platform: CommunityPlatform;
    keywords?: readonly string[];
    relatedAppIds?: readonly string[];
}


export interface FAQData {
    id: string;
    question: string;
    answer: string;
    keywords?: readonly string[];
    category: FAQCategory;
    relatedAppIds?: readonly string[];
    order_index?: number;
    content_format?: 'html' | 'markdown';
}


export interface GuideTopicData {
    id: string;
    title: string;
    slug: string;
    summary?: string;
    readTime?: string;
    keywords?: readonly string[];
    relatedAppIds?: readonly string[];
    relatedExtensionIds?: readonly string[];
}

export interface GuideCategoryData {
    id: string;
    title: string;
    description: string;
    color: string;
    icon: GuideIcon;
    guides: readonly GuideTopicData[];
}

export interface GuideData {
    seoTitle?: string | null;
    id: string;
    title: string;
    slug: string;
    content: string;
    category: string;
    description: string;
    author: string;
    readTime: string;
    tags: string[];
    relatedAppIds: readonly string[];
    relatedExtensionIds: readonly string[];
    updatedAt: string;
    summary?: string;
}


export interface WebsiteData {
    id: string;
    name: string;
    url: string;
    description: string;
    category: WebsiteCategory;
    color: string;
    keywords?: readonly string[];
}

export type BlogPostSummary = Pick<BlogPostData,
    'id' | 'title' | 'slug' | 'excerpt' | 'category' | 'tags' | 'thumbnail_url' | 'thumbnail_alt' |
    'views' | 'is_pinned' | 'published_at' | 'created_at' | 'updated_at'
> & { reading_minutes: number };

export interface BlogPostData {
    id: string;
    title: string;
    slug: string;
    excerpt?: string;
    content: string;
    content_format: 'html' | 'markdown';
    category: string;
    tags: string[];
    author_id?: string;
    author_name?: string;
    author_avatar_url?: string;
    author_role?: string;
    status: 'draft' | 'published' | 'archived';
    is_pinned: boolean;
    thumbnail_url?: string;
    thumbnail_alt?: string;
    seo_title?: string;
    seo_description?: string;
    og_image_url?: string;
    views: number;
    /** Server-computed reading time (same estimate as the list cards). */
    reading_minutes?: number;
    published_at?: string;
    created_at: string;
    updated_at: string;
}
