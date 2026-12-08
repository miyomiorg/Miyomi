<p align="center">
  <a href="https://miyomi.app"><img src="public/logo-lg.png" width="180" alt="Miyomi home"></a>
</p>

# Miyomi

Miyomi is a community-maintained directory of apps, extensions, and setup guides for manga, anime, and light novels. Start with your device, find a reader or player, then check which sources it supports.

[Browse Miyomi](https://miyomi.app) · [Join Discord](https://discord.gg/hfYtH9hrRm) · [Support Miyomi](https://miyomi.app/donate)

## Explore the directory

| Section | What you’ll find |
| --- | --- |
| [Apps](https://miyomi.app/software) | Readers and players for mobile and desktop, with supported platforms, content types, and links to the original projects. |
| [Extensions and repositories](https://miyomi.app/extensions) | Sources and add-ons for compatible apps, with repository links and installation instructions where available. |
| [Guides](https://miyomi.app/guides) | Community walkthroughs for setting up an app, adding sources, or moving a library. |
| [News and articles](https://miyomi.app/blog) | Coverage from the Miyomi team and updates on the directory. |

Third-party developers maintain the software listed on Miyomi. Each listing points back to its project so you can check releases and installation instructions at the source. Use **Feedback** on the site to flag a broken link or report a concern. [Directory disclaimer](https://miyomi.app/about#disclaimer)

## Community and support

Ask a setup question on [Discord](https://discord.gg/hfYtH9hrRm), join the community on [Telegram](https://t.me/iitachiyomi), or visit the [YouTube channel](https://www.youtube.com/@iitachiyomi).

If a guide saved you time or helped you discover a new reader, a donation helps cover the cost of keeping Miyomi online. The donation page shows the estimated running costs, funding progress, and available payment methods.

[Donate via PayPal](https://www.paypal.me/sarlotte01) · [Support on Ko-fi](https://ko-fi.com/miyomi) · [See all ways to donate](https://miyomi.app/donate)

## Contribute

- [Suggest an app or extension](https://miyomi.app/contribute). Include the original project link, supported platforms, and a short description.
- To correct an existing listing, use the edit option on its page. To share a walkthrough, [submit a guide](https://miyomi.app/submit-guide).
- [Open a GitHub issue](https://github.com/miyomiorg/Miyomi/issues/new/choose) for a site bug or feature request. For a code change, start with the [contributor guide](CONTRIBUTING.md).

## How Miyomi runs

The frontend uses React, TypeScript, and Vite. A Hono app on Cloudflare Workers serves the API, public pages, and static assets. Directory records live in Cloudflare D1 (SQLite), with Drizzle managing the schema. Miyomi also has an installable web app with an offline shell, and editorial tools behind two-factor authentication.

### Run locally

Use Node.js 22.18 or later. Install the dependencies and apply the migrations to your local database.

```sh
git clone https://github.com/miyomiorg/Miyomi.git
cd Miyomi
npm ci
npm run d1:migrate:local
```

Run `npm run dev:worker` in one terminal and `npm run dev` in another. Open **http://localhost:8080**. The frontend forwards API requests to the local Worker.

The [developer guide](DEVELOPERS.md) covers sample data, admin setup, tests, and deployment. See the [changelog](CHANGELOG.md) for project history.

## License and branding

The source code is available under the [GNU Affero General Public License v3.0](LICENSE). The Miyomi name and logos identify the official project. Use distinct branding for a public fork or independently hosted version, and contact the team before using Miyomi’s official branding.
