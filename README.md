# Miyomi

Miyomi is a community-maintained directory of apps, extensions, and setup guides for manga, anime, and light novels. Start with the device you use, find an app that fits, then check which extensions it supports before installing anything.

[Visit miyomi.app](https://miyomi.app) · [Apps](https://miyomi.app/software) · [Extensions](https://miyomi.app/extensions) · [Guides](https://miyomi.app/guides) · [News](https://miyomi.app/blog)

- **Apps:** Compare supported platforms and content types, then follow the links to the developer or downloads.
- **Extensions:** Find compatible extensions and repositories. Check the listing for installation instructions and links.
- **Guides:** Set up a reader, add sources, or move an existing library.

Miyomi catalogs third-party projects. It does not host manga chapters, anime episodes, or light novels. The listed projects are maintained by their own developers. See the [directory disclaimer](https://miyomi.app/about#disclaimer).

## Contribute

- **Suggest an app or extension:** Use the [contribution form](https://miyomi.app/contribute). Include the original project link, supported platforms, and a short description.
- **Fix a listing:** Use the edit option on its page. For a setup walkthrough, use [Submit a guide](https://miyomi.app/submit-guide).
- **Improve Miyomi itself:** [Open an issue](https://github.com/miyomiorg/Miyomi/issues/new/choose) for a site bug or feature request. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Run it locally

Use Node.js **22.18 or later**. The frontend is React and TypeScript with Vite. A Hono app on Cloudflare Workers serves the API and site, with data in Cloudflare D1.

```sh
git clone https://github.com/miyomiorg/Miyomi.git
cd Miyomi
npm ci
npm run d1:migrate:local
```

Run `npm run dev:worker` in one terminal and `npm run dev` in another. Open **http://localhost:8080**. The frontend proxies API requests to the local Worker.

See [DEVELOPERS.md](DEVELOPERS.md) for sample data, admin setup, tests, and deployment. The [changelog](CHANGELOG.md) tracks project changes.

## License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE). Use a distinct name and branding for a public fork or independently hosted version; ask the Miyomi team before using its official branding.

[Discord](https://discord.gg/hfYtH9hrRm) · [Telegram](https://t.me/iitachiyomi)
