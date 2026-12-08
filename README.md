# Miyomi

Miyomi is a community-maintained directory of apps, extensions, and guides for manga, anime, and light novels. Find an app for your device, see which extensions it supports, and follow a guide to get started.

[Browse apps](https://miyomi.app/software) · [Find extensions](https://miyomi.app/extensions) · [Read guides](https://miyomi.app/guides)

## What you’ll find

- **Apps** with platform and content information, project links, and downloads from the listed developers.
- **Extensions and repositories** with compatibility details and installation links where available.
- **Guides** for installing software, adding sources, and setting up supported apps.

Miyomi indexes third-party projects. Their developers maintain and publish the software. Check the upstream project before downloading, and use **Feedback** on the site to report a listing. [Directory notice](https://miyomi.app/about#disclaimer)

## Contribute

Use the [contribution form](https://miyomi.app/contribute) to suggest an app or extension. Include a link to the original project and a short description. To improve an existing listing, use the edit option on its page. You can also [submit a guide](https://miyomi.app/submit-guide).

For a site bug or feature request, [open a GitHub issue](https://github.com/miyomiorg/Miyomi/issues/new/choose). Include steps to reproduce a bug or describe what you were trying to do. For code contributions, see the [contributor guide](CONTRIBUTING.md).

## Development

Miyomi uses React, TypeScript, and Vite for the frontend. A Hono app on Cloudflare Workers serves the API, public pages, and static assets. The database is Cloudflare D1, managed with Drizzle.

Local development requires Node.js 22.18 or later. Clone the repository, install dependencies, and apply the local database migrations.

```sh
git clone https://github.com/miyomiorg/Miyomi.git
cd Miyomi
npm ci
npm run d1:migrate:local
```

Start the Worker with `npm run dev:worker` and the frontend with `npm run dev` in a second terminal. The frontend runs at `http://localhost:8080`.

See [DEVELOPERS.md](DEVELOPERS.md) for configuration, sample data, tests, and deployment. Changes to Miyomi are recorded in the [changelog](CHANGELOG.md).

## License and branding

The source code is available under the [GNU Affero General Public License v3.0](LICENSE).

The Miyomi name, logos, and official branding identify the project. Use a distinct name and branding for a public fork or independently hosted version. Contact the Miyomi team for permission to use the official branding.

## Community and support

Join the conversation on [Discord](https://discord.gg/hfYtH9hrRm) or [Telegram](https://t.me/iitachiyomi). If Miyomi has helped you, [a donation](https://miyomi.app/donate) helps keep the directory online and up to date.
