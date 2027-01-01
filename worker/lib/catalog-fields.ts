// Only catalog content. Never snapshot credentials, submitters, contact details or reader activity.
export const listings = ['apps', 'extensions', 'guides', 'blog_posts'];
const fields: Record<string, string> = {
  apps: 'id name slug description short_description author category status version platforms content_types tags compatible_with icon_url icon_color accent_color og_image_url download_url repo_url website_url discord_url upstream_url fork_of metadata social_urls tutorials seo_title seo_description download_count last_release_date created_at updated_at moderator_note note_severity notice_sticky',
  extensions: 'id name slug description short_description author category status info language region auto_url manual_url source_url repo_url website_url discord_url platforms types tags compatible_with icon_url icon_color accent_color og_image_url metadata social_urls tutorials seo_title seo_description download_count last_updated created_at updated_at moderator_note note_severity notice_sticky',
  guides: 'id title slug description content content_html content_format content_mode template_version author author_name author_avatar_url category related_apps related_extensions tags metadata og_image_url seo_title seo_description status published_at created_at updated_at',
  blog_posts: 'id title slug excerpt content content_format category status tags author_name author_role author_avatar_url thumbnail_url thumbnail_alt og_image_url seo_title seo_description is_pinned published_at created_at updated_at',
  faqs: 'id question answer category content_format legacy_id order_index tags created_at updated_at',
  themes: 'id name slug is_active is_seasonal active_from active_to preview_image assets css_variables particle_config created_at updated_at',
  compatibility_groups: 'id name description color icon_url created_at updated_at',
  notices: 'id title message type priority active dismissible start_date end_date created_at updated_at',
  contributors: 'id name contributions created_at',
  app_group_memberships: 'app_id group_id',
  extension_group_memberships: 'extension_id group_id',
};
export const catalog = new Map(Object.entries(fields).map(([table, names]) => [table, names.split(' ')]));
export const triggerCount = catalog.size * 3;
